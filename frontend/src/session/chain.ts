// Reading a session from the chain, sending a move signed by it, and asking Adena to register it.

import type { AppConfig } from "../config";
import { isPackagePath } from "../config";
import { getStatus, isAccountAddress, rpcCall } from "../gno";
import { realmSentence } from "../chain/tx";
import type { AdenaClient, AdenaResponse } from "../wallet/adena";
import { accountOn, classify } from "../wallet/adena";
import { b64, createSessionMessage, revokeSessionMessage, signBytes, signPayload, txBinary, unb64, type Call } from "./codec";
import type { SessionKey } from "./key";

/** A Duel move measured 33.7–47.5M gas. This leaves room for a mate check on a full board. */
export const MOVE_GAS = 80_000_000;
/**
 * Lantern and Orchard moves measured up to 25.5M gas on a local chain (Orchard's OpenVault;
 * Lantern's Solve up to 18.3M, Orchard's Plant up to 14.5M). This leaves room for larger floors.
 */
export const LIGHT_MOVE_GAS = 40_000_000;
/**
 * A key's spend cap: 120 Duel move fees at the gas price when the key is made (19.2 GNOT on Onyx
 * in 2026-11). Every world's key gets the same cap, so a copied key risks the same amount anywhere.
 * The cap pays each move's fee and the storage deposit for what the move writes, which on a local
 * chain was 0.2–0.35 GNOT a move for Lantern and Orchard, several times the fee.
 */
export const CAP_MOVES = 120;
/** How long a key lasts: six hours, long enough for several games. */
export const SESSION_SECONDS = 6 * 60 * 60;
/** Fees are paid at twice the block gas price, so a rise between the read and the block does not refuse a move. */
const PRICE_MARGIN = 2n;

export type GasPrice = { gas: bigint; ugnot: bigint };

/** `auth/gasprice`: the block gas price, such as {"gas":"1000","price":"1ugnot"}. */
export function parseGasPrice(json: string): GasPrice {
  const value = JSON.parse(json) as { gas?: unknown; price?: unknown };
  const gas = typeof value.gas === "string" && /^[1-9]\d*$/.test(value.gas) ? BigInt(value.gas) : 0n;
  const price = typeof value.price === "string" ? /^(\d+)ugnot$/.exec(value.price) : null;
  if (!gas || !price) throw new Error("The chain's gas price is in a form this app cannot read.");
  return { gas, ugnot: BigInt(price[1]!) };
}

/** The fee for one transaction, rounded up, in ugnot. A zero price still pays one ugnot. */
export function feeFor(gasWanted: number, price: GasPrice): bigint {
  const base = (BigInt(gasWanted) * price.ugnot + price.gas - 1n) / price.gas;
  const fee = base * PRICE_MARGIN;
  return fee > 0n ? fee : 1n;
}

export function capFor(price: GasPrice): string {
  return `${feeFor(MOVE_GAS, price) * BigInt(CAP_MOVES)}ugnot`;
}

/** The realms and the gas per move a key is registered for. */
export type KeyScope = { paths: string[]; gas: number };

async function abci(config: AppConfig, path: string): Promise<{ data: string; error: string }> {
  const rpc = await rpcCall(config.rpcUrl, "relay-worlds-session", "abci_query", { path, data: "" });
  const base = rpc.result?.response?.ResponseBase;
  if (!base) throw new Error("RPC response did not include an application query result.");
  if (base.Error) return { data: "", error: base.Log || "The query failed." };
  return { data: base.Data ? new TextDecoder().decode(unb64(base.Data)) : "", error: "" };
}

export async function readGasPrice(config: AppConfig): Promise<GasPrice> {
  const { data, error } = await abci(config, "auth/gasprice");
  if (error || !data) throw new Error("The chain did not report a gas price.");
  return parseGasPrice(data);
}

export type SessionAccount = { accountNumber: string; sequence: string; expiresAt: number; spendLimit: bigint; spendUsed: bigint; allowPaths: string[] };

const ugnot = (coins: unknown) => {
  const match = typeof coins === "string" ? /^(\d+)ugnot$/.exec(coins) : null;
  return match ? BigInt(match[1]!) : 0n;
};
const amino = (value: unknown) => (typeof value === "string" && /^\d+$/.test(value) ? value : typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? String(value) : "");

/** The session account's JSON, or null when the chain has no such session. */
export function parseSessionAccount(raw: string): SessionAccount | null {
  if (!raw || raw === "null") return null;
  const j = JSON.parse(raw) as { BaseSessionAccount?: { BaseAccount?: Record<string, unknown>; expires_at?: unknown; spend_limit?: unknown; spend_used?: unknown }; allow_paths?: unknown };
  const base = j.BaseSessionAccount;
  const account = base?.BaseAccount;
  if (!base || !account) throw new Error("The session account is in a form this app cannot read.");
  const accountNumber = amino(account.account_number);
  const sequence = amino(account.sequence) || "0";
  const expires = amino(base.expires_at);
  if (!accountNumber) throw new Error("The session account has no account number.");
  return {
    accountNumber, sequence,
    expiresAt: expires ? Number(expires) : 0,
    spendLimit: ugnot(base.spend_limit),
    spendUsed: ugnot(base.spend_used),
    allowPaths: Array.isArray(j.allow_paths) ? j.allow_paths.filter((p): p is string => typeof p === "string") : [],
  };
}

export async function readSessionAccount(config: AppConfig, main: string, sessionAddr: string): Promise<SessionAccount | null> {
  if (!isAccountAddress(main) || !isAccountAddress(sessionAddr)) throw new Error("That session cannot be read.");
  const { data, error } = await abci(config, `auth/accounts/${main}/session/${sessionAddr}`);
  if (error) {
    if (/SessionNotFound|session not found|unknown session/i.test(error)) return null;
    throw new Error("The chain could not read the session.");
  }
  return parseSessionAccount(data);
}

export type SessionState =
  | { state: "ready"; account: SessionAccount; fee: bigint }
  | { state: "missing" | "expired" | "spent" | "elsewhere" };

/**
 * Whether the key can sign one more move: registered, unexpired by block time, allowed every
 * realm of the scope, with the cap left for one more fee. The chain checks all of it again.
 */
export function judgeSession(account: SessionAccount | null, paths: string | string[], blockTime: number, fee: bigint): SessionState {
  if (!account) return { state: "missing" };
  if (account.expiresAt > 0 && blockTime >= account.expiresAt) return { state: "expired" };
  if (!(typeof paths === "string" ? [paths] : paths).every((path) => account.allowPaths.includes(`vm/exec:${path}`))) return { state: "elsewhere" };
  if (account.spendLimit - account.spendUsed < fee) return { state: "spent" };
  return { state: "ready", account, fee };
}

export async function sessionState(config: AppConfig, main: string, key: SessionKey, scope: KeyScope): Promise<SessionState> {
  const [account, price, status] = await Promise.all([readSessionAccount(config, main, key.address), readGasPrice(config), getStatus(config.rpcUrl)]);
  const blockTime = Math.floor(Date.parse(status.time) / 1000);
  return judgeSession(account, scope.paths, Number.isFinite(blockTime) ? blockTime : 0, feeFor(scope.gas, price));
}

export type SendResult = { ok: true; height: string; hash: string } | { ok: false; message: string; retry: "sequence" | "fee" | "" };

type BroadcastResponse = {
  height?: unknown;
  hash?: unknown;
  check_tx?: { ResponseBase?: { Error?: unknown; Log?: string } };
  deliver_tx?: { ResponseBase?: { Error?: unknown; Log?: string } };
};

/** A broadcast_tx_commit reply, as the move's result. Ante refusals come from check_tx, realm panics from deliver_tx. */
export function readBroadcast(res: BroadcastResponse): SendResult {
  const check = res.check_tx?.ResponseBase ?? {};
  const deliver = res.deliver_tx?.ResponseBase ?? {};
  if (check.Error) {
    const log = check.Log ?? "";
    if (/signature verification failed|account sequence|wrong sequence/i.test(log)) return { ok: false, message: "The session's sequence moved. Try again.", retry: "sequence" };
    if (/insufficient fees/i.test(log)) return { ok: false, message: "The chain's gas price rose. Try again.", retry: "fee" };
    if (/SessionExpired|session expired/i.test(log)) return { ok: false, message: "The session key has expired.", retry: "" };
    if (/SessionNotAllowed|not allowed/i.test(log)) return { ok: false, message: "The session key is not allowed to do that.", retry: "" };
    if (/spend limit|SpendLimit/i.test(log)) return { ok: false, message: "The session key's spend cap is used up.", retry: "" };
    if (/unknown session/i.test(log)) return { ok: false, message: "This session key is not registered for this wallet.", retry: "" };
    return { ok: false, message: realmSentence(log || "The chain refused the move."), retry: "" };
  }
  if (deliver.Error) return { ok: false, message: realmSentence(deliver.Log || "The move failed."), retry: "" };
  const height = amino(res.height);
  return { ok: true, height, hash: typeof res.hash === "string" ? res.hash : "" };
}

async function broadcastOnce(config: AppConfig, main: string, key: SessionKey, call: Call, price: GasPrice, gas: number): Promise<SendResult> {
  const account = await readSessionAccount(config, main, key.address);
  if (!account) return { ok: false, message: "This session key is not registered for this wallet.", retry: "" };
  const gasFee = `${feeFor(gas, price)}ugnot`;
  const payload = signPayload({ chainId: config.chainId, accountNumber: account.accountNumber, sequence: account.sequence, gasWanted: gas, gasFee, call });
  const signature = signBytes(key.secret, payload);
  const tx = txBinary({ call, gasWanted: gas, gasFee, pub: key.pub, signature, sessionAddr: key.address });
  const rpc = await rpcCall(config.rpcUrl, "relay-worlds-move", "broadcast_tx_commit", { tx: b64(tx) });
  return readBroadcast((rpc.result ?? {}) as BroadcastResponse);
}

/**
 * Signs one realm call with the session key and waits for its block. A moved sequence or a risen
 * gas price is read again and sent once more. Every other refusal is returned in the chain's words.
 * An argument may be up to 128 printable characters: a Lantern floor key is 64 hex characters.
 */
export async function sendWithSession(config: AppConfig, main: string, key: SessionKey, pkg: string, func: string, args: string[], gas = MOVE_GAS): Promise<SendResult> {
  if (!isPackagePath(pkg) || !/^[A-Z][A-Za-z]{0,30}$/.test(func) || args.some((a) => a.length > 128 || /[^\x20-\x7e]/.test(a))) {
    return { ok: false, message: "That move cannot be sent.", retry: "" };
  }
  const call: Call = { caller: main, pkgPath: pkg, func, args };
  let result = await broadcastOnce(config, main, key, call, await readGasPrice(config), gas);
  if (!result.ok && result.retry) result = await broadcastOnce(config, main, key, call, await readGasPrice(config), gas);
  return result;
}

export type RegisterResult = { kind: "sent"; hash: string } | { kind: "unsupported" } | { kind: "problem"; message: string; rejected: boolean };


function judge(response: AdenaResponse): RegisterResult {
  // Adena v1.22.5 answers a message shape it does not accept with INVALID_FORMAT (1002) and no popup.
  if (response.code === 1002 || response.type === "INVALID_FORMAT") return { kind: "unsupported" };
  const judged = classify(response);
  if (judged.kind === "sent") return judged;
  if (judged.kind === "rejected") return { kind: "problem", message: "The wallet declined the session key.", rejected: true };
  if (judged.kind === "failed") return { kind: "problem", message: judged.message, rejected: false };
  return { kind: "problem", message: "The wallet did not return a transaction hash.", rejected: false };
}

/** One Adena approval: register `key` for the scope's realms only, for six hours, with the 120-move cap. */
export async function registerSession(client: AdenaClient, config: AppConfig, main: string, key: SessionKey, scope: KeyScope, price: GasPrice, blockTime: number): Promise<RegisterResult & { expiresAt: number; spendLimit: string }> {
  const expiresAt = blockTime + SESSION_SECONDS;
  const spendLimit = capFor(price);
  const current = await accountOn(client, config.chainId);
  if (!("address" in current)) return { kind: "problem", message: current.kind === "wrongNetwork" ? `Adena is on ${current.chainId}. Switch it to ${config.chainId}.` : "Connect the wallet for this seat.", rejected: false, expiresAt, spendLimit };
  if (current.address !== main) return { kind: "problem", message: "The active wallet changed. Reconnect the wallet for this seat.", rejected: false, expiresAt, spendLimit };
  if (!client.rawContract) return { kind: "unsupported", expiresAt, spendLimit };
  const message = createSessionMessage({ main, pub: key.pub, paths: scope.paths, expiresAt, spendLimit });
  const response = await client.rawContract({ messages: [message], gasFee: Number(feeFor(10_000_000, price)), gasWanted: 10_000_000, memo: "" });
  return { ...judge(response), expiresAt, spendLimit };
}

/** One Adena approval to revoke the key on chain. The local key is deleted either way by the caller. */
export async function revokeSession(client: AdenaClient, main: string, key: SessionKey, price: GasPrice): Promise<RegisterResult> {
  if (!client.rawContract) return { kind: "unsupported" };
  const response = await client.rawContract({ messages: [revokeSessionMessage(main, key.pub)], gasFee: Number(feeFor(10_000_000, price)), gasWanted: 10_000_000, memo: "" });
  return judge(response);
}
