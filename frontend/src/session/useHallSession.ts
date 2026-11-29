// The page's session key for one wallet in one Duel hall, and its state on chain.

import { useCallback, useEffect, useRef, useState } from "react";
import type { AppConfig } from "../config";
import { getStatus } from "../gno";
import { readTx } from "../chain/tx";
import { browserAdena } from "../wallet/adena";
import { capFor, feeFor, MOVE_GAS, readGasPrice, registerSession, revokeSession, sessionState, type SessionState } from "./chain";
import { forgetSession, loadSession, newSessionKey, saveSession, sessionFromSecret, storeName, type SessionKey } from "./key";

export type HallStatus = "checking" | "none" | "waiting" | "ready" | "expired" | "spent" | "elsewhere" | "error";

export type HallSession = {
  status: HallStatus;
  key: SessionKey | null;
  /** Block time the key stops working, from what the chain stored. */
  expiresAt: number;
  /** About how many more moves the cap pays for. */
  movesLeft: number;
  message: string;
};

export type ReadyOutcome = { kind: "ready" } | { kind: "install" } | { kind: "unsupported" } | { kind: "rejected" } | { kind: "failed"; message: string };

const empty: HallSession = { status: "checking", key: null, expiresAt: 0, movesLeft: 0, message: "" };

/** What the hall card shows, from the chain's answer about the key. */
export function hallFrom(state: SessionState, key: SessionKey | null): HallSession {
  if (state.state !== "ready") return { status: state.state === "missing" ? "none" : state.state, key, expiresAt: 0, movesLeft: 0, message: "" };
  const left = state.account.spendLimit - state.account.spendUsed;
  return { status: "ready", key, expiresAt: state.account.expiresAt, movesLeft: Number(left / state.fee), message: "" };
}

/** ugnot as GNOT for people, such as 19.2 GNOT. */
export function gnot(ugnot: bigint): string {
  const whole = ugnot / 1_000_000n;
  const fraction = (ugnot % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return `${whole}${fraction ? `.${fraction}` : ""} GNOT`;
}

/** The terms the wallet is asked to approve, for the confirm sheet. */
export async function hallTerms(config: AppConfig): Promise<{ cap: string; fee: string }> {
  const price = await readGasPrice(config);
  return { cap: gnot(BigInt(capFor(price).replace("ugnot", ""))), fee: gnot(feeFor(MOVE_GAS, price)) };
}

export function useHallSession(config: AppConfig, main: string, hall: string) {
  const [session, setSession] = useState<HallSession>(empty);
  const name = main && hall ? storeName(config.chainId, main, hall) : "";
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++generation.current;
    if (!name) { setSession({ ...empty, status: "none" }); return; }
    try {
      const stored = await loadSession(name);
      const key = stored ? sessionFromSecret(stored.secret) : null;
      const next = key ? hallFrom(await sessionState(config, main, key, hall), key) : { ...empty, status: "none" as const };
      if (generation.current === mine) setSession(next);
    } catch (error) {
      if (generation.current === mine) setSession({ ...empty, status: "error", message: error instanceof Error ? error.message : "The session key could not be checked." });
    }
  }, [config, main, hall, name]);

  useEffect(() => { void refresh(); }, [refresh]);

  /** One Adena approval, then waits for the block and checks the key on chain. */
  const register = useCallback(async (): Promise<ReadyOutcome> => {
    const client = browserAdena();
    if (!client) return { kind: "install" };
    const key = newSessionKey();
    const [price, status] = await Promise.all([readGasPrice(config), getStatus(config.rpcUrl)]);
    const blockTime = Math.floor(Date.parse(status.time) / 1000);
    if (!Number.isFinite(blockTime)) return { kind: "failed", message: "The chain did not report its time." };
    const result = await registerSession(client, config, main, key, hall, price, blockTime);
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
  }, [config, main, hall, name, refresh]);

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
