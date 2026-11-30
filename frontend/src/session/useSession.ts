// The page's session key for one wallet in one world's realms, and its state on chain.

import { useCallback, useEffect, useRef, useState } from "react";
import type { AppConfig } from "../config";
import { getStatus } from "../gno";
import { readTx } from "../chain/tx";
import { browserAdena } from "../wallet/adena";
import { capFor, feeFor, readGasPrice, registerSession, revokeSession, sessionState, type SessionState } from "./chain";
import type { SessionScope } from "./scope";
import { scopeId } from "./scope";
import { forgetSession, loadSession, newSessionKey, saveSession, sessionFromSecret, storeName, type SessionKey } from "./key";

export type SessionStatus = "checking" | "none" | "waiting" | "ready" | "expired" | "spent" | "elsewhere" | "error";

export type WorldSession = {
  status: SessionStatus;
  key: SessionKey | null;
  /** Block time the key stops working, from what the chain stored. */
  expiresAt: number;
  /** What is left of the spending cap, in ugnot. */
  capLeft: bigint;
  /** About how many more moves that pays for at this key's own cost per move so far, or -1 before its first move. */
  movesLeft: number;
  message: string;
};

export type ReadyOutcome = { kind: "ready" } | { kind: "install" } | { kind: "unsupported" } | { kind: "rejected" } | { kind: "failed"; message: string };

const empty: WorldSession = { status: "checking", key: null, expiresAt: 0, capLeft: 0n, movesLeft: -1, message: "" };

/** What the Ready card shows, from the chain's answer about the key. */
export function sessionFrom(state: SessionState, key: SessionKey | null): WorldSession {
  if (state.state !== "ready") return { ...empty, status: state.state === "missing" ? "none" : state.state, key };
  const { spendLimit, spendUsed, sequence, expiresAt } = state.account;
  const left = spendLimit - spendUsed;
  // A move costs its fee plus the storage it writes, so the fee alone overstates what is left.
  const moves = BigInt(sequence || "0");
  const perMove = moves > 0n && spendUsed > 0n ? spendUsed / moves : 0n;
  return { status: "ready", key, expiresAt, capLeft: left, movesLeft: perMove > 0n ? Number(left / perMove) : -1, message: "" };
}

/** ugnot as GNOT for people, such as 19.2 GNOT. */
export function gnot(ugnot: bigint): string {
  const whole = ugnot / 1_000_000n;
  const fraction = (ugnot % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return `${whole}${fraction ? `.${fraction}` : ""} GNOT`;
}

/** The terms the wallet is asked to approve, for the confirm sheet. */
export async function sessionTerms(config: AppConfig, scope: SessionScope): Promise<{ cap: string; fee: string }> {
  const price = await readGasPrice(config);
  return { cap: gnot(BigInt(capFor(price).replace("ugnot", ""))), fee: gnot(feeFor(scope.gas, price)) };
}

/**
 * The session key for `main` in the scope's realms. With no wallet or no scope (practice, a
 * spectator) it stays "none" and does nothing.
 */
export function useSession(config: AppConfig, main: string, scope: SessionScope | null) {
  const [session, setSession] = useState<WorldSession>(empty);
  const realms = scope ? scopeId(scope) : "";
  const gas = scope?.gas ?? 0;
  const name = main && realms ? storeName(config.chainId, main, realms) : "";
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++generation.current;
    if (!name) { setSession({ ...empty, status: "none" }); return; }
    try {
      const stored = await loadSession(name);
      const key = stored ? sessionFromSecret(stored.secret) : null;
      const next = key ? sessionFrom(await sessionState(config, main, key, { paths: realms.split(","), gas }), key) : { ...empty, status: "none" as const };
      if (generation.current === mine) setSession(next);
    } catch (error) {
      if (generation.current === mine) setSession({ ...empty, status: "error", message: error instanceof Error ? error.message : "The session key could not be checked." });
    }
  }, [config, main, realms, gas, name]);

  useEffect(() => { void refresh(); }, [refresh]);

  /** One Adena approval, then waits for the block and checks the key on chain. */
  const register = useCallback(async (): Promise<ReadyOutcome> => {
    const client = browserAdena();
    if (!client) return { kind: "install" };
    const key = newSessionKey();
    const [price, status] = await Promise.all([readGasPrice(config), getStatus(config.rpcUrl)]);
    const blockTime = Math.floor(Date.parse(status.time) / 1000);
    if (!Number.isFinite(blockTime)) return { kind: "failed", message: "The chain did not report its time." };
    if (!realms) return { kind: "failed", message: "This world has no realms for a session key." };
    const result = await registerSession(client, config, main, key, { paths: realms.split(","), gas }, price, blockTime);
    if (result.kind === "unsupported") return { kind: "unsupported" };
    if (result.kind === "problem") return result.rejected ? { kind: "rejected" } : { kind: "failed", message: result.message };
    await saveSession(name, { secret: key.secret, expiresAt: result.expiresAt, spendLimit: result.spendLimit });
    setSession({ ...empty, status: "waiting", key });
    for (let i = 0; i < 40; i++) {
      const tx = await readTx(config.rpcUrl, result.hash);
      if (tx.state === "failed") {
        await forgetSession(name);
        await refresh();
        return { kind: "failed", message: tx.message };
      }
      if (tx.state === "confirmed") {
        await refresh();
        return { kind: "ready" };
      }
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    await refresh();
    return { kind: "failed", message: "The approval has not landed yet. This page checks again on its own." };
  }, [config, main, realms, gas, name, refresh]);

  /** Deletes the key from this browser. With `revoke`, also asks the wallet to revoke it on chain. */
  const forget = useCallback(async (revoke: boolean): Promise<ReadyOutcome> => {
    const key = session.key;
    let outcome: ReadyOutcome = { kind: "ready" };
    if (revoke && key) {
      const client = browserAdena();
      if (!client) outcome = { kind: "install" };
      else {
        const result = await revokeSession(client, main, key, await readGasPrice(config));
        if (result.kind === "unsupported") outcome = { kind: "unsupported" };
        else if (result.kind === "problem") outcome = result.rejected ? { kind: "rejected" } : { kind: "failed", message: result.message };
      }
    }
    if (name) await forgetSession(name);
    await refresh();
    return outcome;
  }, [config, main, name, refresh, session.key]);

  return { session, refresh, register, forget };
}
