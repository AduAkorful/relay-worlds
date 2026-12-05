import { useEffect, useSyncExternalStore } from "react";
import type { AppConfig } from "../config";
import type { WalletView } from "../ui/Chrome";
import { accountOn, browserAdena, connectAccount, onAdenaChange, switchChain, type WalletProblem } from "./adena";

export type AccountSheet =
  | { stage: "install" }
  | { stage: "locked" }
  | { stage: "rejected" }
  | { stage: "wrongNetwork"; actual: string }
  | { stage: "noAccount" }
  | { stage: "failed"; message: string };

type Snapshot = { wallet: WalletView; sheet: AccountSheet | null };

let snapshot: Snapshot = { wallet: { kind: "disconnected" }, sheet: null };
const listeners = new Set<() => void>();

function publish(next: Snapshot): void {
  snapshot = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSnapshot(): Snapshot {
  return snapshot;
}

function sheetFor(problem: WalletProblem): AccountSheet {
  if (problem.kind === "wrongNetwork") return { stage: "wrongNetwork", actual: problem.chainId };
  if (problem.kind === "failed") return { stage: "failed", message: problem.message };
  if (problem.kind === "install") return { stage: "install" };
  if (problem.kind === "noAccount") return { stage: "noAccount" };
  if (problem.kind === "rejected") return { stage: "rejected" };
  return { stage: "locked" };
}

export function dismissAccount(): void {
  publish({ ...snapshot, sheet: null });
}

// Disconnect lasts for this page load: the page stops asking Adena on its own until Connect is pressed.
let userLeft = false;

export function disconnectAccount(): void {
  userLeft = true;
  publish({ wallet: { kind: "disconnected" }, sheet: null });
}

/** How long a page waits for Adena's injected API before treating the browser as having none. */
export const ADENA_WAIT_MS = 5_000;
const ADENA_POLL_MS = 250;

let probing = false;
let watching = false;

/**
 * Asks Adena for its active account without a popup. Adena injects its API some time after the page starts,
 * so a fresh load (the "Open invitation" link, a pasted run link) may find no wallet on the first try.
 * Returns false while the API is missing.
 */
async function probe(config: AppConfig, force = false): Promise<boolean> {
  const client = browserAdena();
  if (!client) return false;
  if (userLeft || probing || (!force && snapshot.wallet.kind === "connected")) return true;
  probing = true;
  try {
    const result = await accountOn(client, config.chainId);
    if (userLeft) return true;
    if ("address" in result) {
      const current = snapshot.wallet;
      if (current.kind !== "connected" || current.address !== result.address) {
        publish({ wallet: { kind: "connected", address: result.address, role: "Connected", warnNetwork: false }, sheet: snapshot.sheet });
      }
    } else if (force && snapshot.wallet.kind === "connected") {
      // The active account went away or moved to another network: the page no longer speaks for it.
      publish({ wallet: { kind: "disconnected" }, sheet: snapshot.sheet });
    }
  } catch {
    // A wallet that cannot answer leaves the page as it was.
  } finally {
    probing = false;
  }
  return true;
}

export function watchWallet(config: AppConfig): void {
  if (watching) return;
  watching = true;
  const started = Date.now();
  const retry = () => {
    void probe(config).then((found) => {
      if (found) { onAdenaChange(() => { void probe(config, true); }); return; }
      if (Date.now() - started < ADENA_WAIT_MS) window.setTimeout(retry, ADENA_POLL_MS);
    });
  };
  retry();
  // Unlocking Adena or switching to the invited wallet happens outside the page; look again on return.
  const again = () => { if (document.visibilityState === "visible") void probe(config, snapshot.wallet.kind === "connected"); };
  window.addEventListener("focus", again);
  document.addEventListener("visibilitychange", again);
}

export async function connect(config: AppConfig): Promise<void> {
  const client = browserAdena();
  if (!client) {
    publish({ wallet: snapshot.wallet, sheet: { stage: "install" } });
    return;
  }
  userLeft = false;
  try {
    const result = await connectAccount(client, config.chainId);
    if ("address" in result) {
      publish({ wallet: { kind: "connected", address: result.address, role: "Connected", warnNetwork: false }, sheet: null });
      return;
    }
    publish({ wallet: snapshot.wallet.kind === "connected" ? snapshot.wallet : { kind: "disconnected" }, sheet: sheetFor(result) });
  } catch (error) {
    publish({ wallet: snapshot.wallet, sheet: { stage: "failed", message: error instanceof Error ? error.message : "Adena could not connect." } });
  }
}

export async function switchToConfigured(config: AppConfig): Promise<void> {
  const client = browserAdena();
  if (!client) return;
  try {
    const result = await switchChain(client, config.chainId);
    if ("address" in result) {
      publish({ wallet: { kind: "connected", address: result.address, role: "Connected", warnNetwork: false }, sheet: null });
      return;
    }
    publish({ wallet: { kind: "disconnected" }, sheet: sheetFor(result) });
  } catch (error) {
    publish({ wallet: snapshot.wallet, sheet: { stage: "failed", message: error instanceof Error ? error.message : "Adena could not switch network." } });
  }
}

export function useAccount(config: AppConfig): Snapshot & { connect: () => void; dismiss: () => void; disconnect: () => void; useNetwork: () => void } {
  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  useEffect(() => { watchWallet(config); }, [config]);
  return {
    ...current,
    connect: () => { void connect(config); },
    dismiss: dismissAccount,
    disconnect: disconnectAccount,
    useNetwork: () => { void switchToConfigured(config); },
  };
}
