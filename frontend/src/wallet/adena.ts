import { isPackagePath } from "../config";
import { isAccountAddress } from "../gno";
import { realmSentence } from "../chain/tx";
import { isRecord } from "../chain/json";

/** The injected Adena response, from the wallet docs checked 2026-11-27. */
export type AdenaResponse = {
  code?: number;
  status?: string;
  type?: string;
  message?: string;
  data?: unknown;
};

export type AdenaClient = {
  establish(name: string): Promise<AdenaResponse>;
  account(): Promise<AdenaResponse>;
  switchNetwork(chainId: string): Promise<AdenaResponse>;
  contract(message: CallMessage): Promise<AdenaResponse>;
  /** DoContract with another message type, such as the Duel's session key. */
  rawContract?(message: unknown): Promise<AdenaResponse>;
};

export type CallMessage = {
  messages: [{
    type: "/vm.m_call";
    value: { caller: string; send: ""; pkg_path: string; func: string; args: string[] };
  }];
};

export type Account = { address: string; chainId: string };

export type WalletProblem =
  | { kind: "install" }
  | { kind: "locked" }
  | { kind: "rejected" }
  | { kind: "wrongNetwork"; chainId: string }
  | { kind: "noAccount" }
  | { kind: "failed"; message: string };

export type CallResult =
  | { kind: "sent"; hash: string }
  | WalletProblem;

const siteName = "Relay Worlds";

type Injected = {
  AddEstablish?: (name: string) => Promise<AdenaResponse>;
  GetAccount?: () => Promise<AdenaResponse>;
  SwitchNetwork?: (chainId: string) => Promise<AdenaResponse>;
  DoContract?: (message: unknown) => Promise<AdenaResponse>;
  On?: (event: string, callback: (value: unknown) => void) => void;
};

/** Calls back when Adena reports another active account or network. A wallet without events does nothing. */
export function onAdenaChange(callback: () => void): void {
  const adena = (globalThis as { adena?: Injected }).adena;
  if (typeof adena?.On !== "function") return;
  try {
    adena.On("changedAccount", () => callback());
    adena.On("changedNetwork", () => callback());
  } catch {
    // Older Adena builds have no events; the page still asks again when it regains focus.
  }
}

export function browserAdena(): AdenaClient | null {
  const adena = (globalThis as { adena?: Injected }).adena;
  if (!adena?.AddEstablish || !adena.GetAccount || !adena.SwitchNetwork || !adena.DoContract) return null;
  const establish = adena.AddEstablish.bind(adena);
  const account = adena.GetAccount.bind(adena);
  const switchNetwork = adena.SwitchNetwork.bind(adena);
  const contract = adena.DoContract.bind(adena);
  return { establish, account, switchNetwork, contract, rawContract: contract };
}

export function callMessage(caller: string, pkg: string, func: string, args: string[]): CallMessage {
  if (!isAccountAddress(caller)) throw new Error("That wallet address cannot sign.");
  if (!isPackagePath(pkg)) throw new Error("That package path cannot be called.");
  if (!/^[A-Za-z][A-Za-z0-9]{0,40}$/.test(func)) throw new Error("That function cannot be called.");
  if (args.some((arg) => arg.length > 200 || /[^\x20-\x7e]/.test(arg))) throw new Error("That argument cannot be sent.");
  return { messages: [{ type: "/vm.m_call", value: { caller, send: "", pkg_path: pkg, func, args } }] };
}

export function classify(response: AdenaResponse): WalletProblem | { kind: "ok" } | { kind: "sent"; hash: string } {
  const type = response.type ?? "";
  const failure = response.status === "failure" || (typeof response.code === "number" && response.code !== 0);
  // Adena 1.22.5 answers a DoContract that landed with TRANSACTION_SUCCESS. The other two are the documented names.
  if (!failure && (type === "TRANSACTION_SUCCESS" || type === "TRANSACTION_SENT" || type === "TRANSACTION_BROADCAST_SUCCESS")) {
    const hash = isRecord(response.data) && typeof response.data.hash === "string" ? response.data.hash : "";
    if (!hash) return { kind: "failed", message: "The wallet did not return a transaction hash." };
    return { kind: "sent", hash };
  }
  if (!failure && (type === "CONNECTION_SUCCESS" || type === "GET_ACCOUNT" || type === "SWITCH_NETWORK_SUCCESS" || type === "ALREADY_CONNECTED" || type === "REDUNDANT_CHANGE_REQUEST")) {
    return { kind: "ok" };
  }
  if (type === "ALREADY_CONNECTED" || type === "REDUNDANT_CHANGE_REQUEST") return { kind: "ok" };
  if (type === "WALLET_LOCKED" || response.code === 2000) return { kind: "locked" };
  if (type === "NO_ACCOUNT" || response.code === 3002) return { kind: "noAccount" };
  if (type === "TRANSACTION_REJECTED" || type === "CONNECTION_REJECTED" || type === "SWITCH_NETWORK_REJECTED" || type === "SIGN_REJECTED" || response.code === 4000) {
    return { kind: "rejected" };
  }
  if (type === "NOT_CONNECTED" || response.code === 1000) return { kind: "failed", message: "Adena has not connected to this page." };
  // A refusal the wallet simulated carries the realm's panic and a stack trace. Keep the sentence.
  const message = response.message || "Adena could not complete that.";
  return { kind: "failed", message: message.includes("panic: ") ? realmSentence(message) : message };
}

export function readAccount(response: AdenaResponse): Account | null {
  if (!isRecord(response.data) || typeof response.data.address !== "string" || typeof response.data.chainId !== "string") return null;
  if (!isAccountAddress(response.data.address)) return null;
  return { address: response.data.address, chainId: response.data.chainId };
}

export async function connectAccount(client: AdenaClient, chainId: string): Promise<Account | WalletProblem> {
  const established = classify(await client.establish(siteName));
  if (established.kind !== "ok") return established.kind === "sent" ? { kind: "failed", message: "Adena could not connect." } : established;
  return accountOn(client, chainId);
}

export async function accountOn(client: AdenaClient, chainId: string): Promise<Account | WalletProblem> {
  const response = await client.account();
  const judged = classify(response);
  if (judged.kind !== "ok") return judged.kind === "sent" ? { kind: "failed", message: "Adena did not return an account." } : judged;
  const account = readAccount(response);
  if (!account) return { kind: "failed", message: "Adena did not return an account." };
  if (account.chainId !== chainId) return { kind: "wrongNetwork", chainId: account.chainId };
  return account;
}

export async function switchChain(client: AdenaClient, chainId: string): Promise<Account | WalletProblem> {
  const switched = classify(await client.switchNetwork(chainId));
  if (switched.kind !== "ok") return switched.kind === "sent" ? { kind: "failed", message: "Adena could not switch network." } : switched;
  return accountOn(client, chainId);
}

export async function sendCall(client: AdenaClient, chainId: string, caller: string, pkg: string, func: string, args: string[]): Promise<CallResult> {
  const current = await accountOn(client, chainId);
  if (!("address" in current)) return current;
  if (current.address !== caller) return { kind: "failed", message: "The active wallet changed. Reconnect the wallet for this seat." };
  const response = await client.contract(callMessage(caller, pkg, func, args));
  const judged = classify(response);
  if (judged.kind === "ok") return { kind: "failed", message: "The wallet did not return a transaction hash." };
  return judged;
}
