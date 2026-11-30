import { useEffect, useSyncExternalStore } from "react";
import type { AppConfig } from "../config";
import { healthBlockMs } from "../chain/health";
import { createdRunId, readTx, eventValue } from "../chain/tx";
import { rememberSeatCode } from "../chain/seats";
import { clearPending, loadPending, pendingKey, savePending, type PendingTx } from "./pending";
import type { TxSheet } from "../ui/SigningSheet";

const timeoutMs = 60_000;
const sheets = new Map<string, { entry: PendingTx; sheet: TxSheet }>();
const watching = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;

function publish(entry: PendingTx, sheet: TxSheet) {
  sheets.set(pendingKey(entry), { entry, sheet });
  changed();
}

function changed() {
  version++;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function visibleEntry(config: AppConfig, address: string) {
  return [...sheets.entries()].find(([, item]) => inScope(item.entry, config, address));
}

function inScope(entry: PendingTx, config: AppConfig, address: string): boolean {
  return entry.chainId === config.chainId && entry.deployment === config.directoryPath && entry.address === address;
}

export function dismissTx(config: AppConfig, address: string): void {
  const key = visibleEntry(config, address)?.[0];
  if (key) sheets.delete(key);
  changed();
}

export function remember(config: AppConfig, entry: Omit<PendingTx, "chainId" | "deployment" | "since">): void {
  const pending = { ...entry, chainId: config.chainId, deployment: config.directoryPath, since: Date.now() };
  savePending(pending);
  start(config, pending);
}

export function txUrl(config: AppConfig, hash: string): string {
  return config.txUrlTemplate?.replaceAll("{hash}", encodeURIComponent(hash)) ?? "";
}

function start(config: AppConfig, entry: PendingTx) {
  const key = pendingKey(entry);
  if (watching.has(key)) return;
  watching.add(key);
  void step(config, entry);
}

async function step(config: AppConfig, entry: PendingTx): Promise<void> {
  const key = pendingKey(entry);
  const url = txUrl(config, entry.hash);
  const left = entry.since + timeoutMs - Date.now();
  if (left <= 0) {
    watching.delete(key);
    publish(entry, {
      stage: "unknown", hash: entry.hash, txUrl: url, action: entry.action,
      onResume: () => {
        const latest = loadPending().find((item) => pendingKey(item) === key);
        if (!latest) { sheets.delete(key); changed(); return; }
        const resumed = { ...latest, since: Date.now() };
        savePending(resumed);
        start(config, resumed);
      },
    });
    return;
  }
  publish(entry, { stage: "broadcast", hash: entry.hash, txUrl: url, action: entry.action });
  const outcome = await readTx(config.rpcUrl, entry.hash, AbortSignal.timeout(Math.min(left, 8_000)));
  const current = loadPending().find((item) => pendingKey(item) === key);
  if (!current) {
    watching.delete(key);
    sheets.delete(key);
    changed();
    return;
  }
  if (outcome.state === "pending") {
    window.setTimeout(() => { void step(config, current); }, Math.min(healthBlockMs(), Math.max(0, current.since + timeoutMs - Date.now())));
    return;
  }
  clearPending(current);
  watching.delete(key);
  if (outcome.state === "failed") {
    publish(entry, { stage: "failed", message: outcome.message, fallback: "" });
    return;
  }
  if (entry.kind === "create") {
    const id = createdRunId(outcome.events, entry.target, entry.address, entry.invited ?? "");
    if (id && entry.seatCode) rememberSeatCode(config, entry.target, id, entry.seatCode);
    publish(entry, id
      ? { stage: "confirmed", title: "Invitation ready", detail: `Run ${id} was created.`, link: [`/w/${entry.worldId}/run/${id}${entry.seatCode ? `#seat=${entry.seatCode}` : ""}`, "Open invitation"] }
      : { stage: "confirmed", title: "Transaction recorded", detail: "The invitation could not be identified from its receipt.", link: ["/runs", "Open My runs"] });
    return;
  }
  const move = eventValue(outcome.events, "RunMove", entry.target, { runID: entry.runId, action: entry.action });
  publish(entry, {
    stage: "confirmed",
    title: entry.kind === "accept" ? "Accepted" : moveTitles[move?.outcome ?? ""] ?? "Recorded",
    detail: move?.reason || moveDetails[move?.outcome ?? ""] || "The chain recorded the transaction.",
  });
}

// A committed miss or ending is still a recorded transaction, but not a step forward.
const moveTitles: Record<string, string> = {
  miss: "Not this time",
  ended: "The run ended",
};

const moveDetails: Record<string, string> = {
  advanced: "Your move advanced the run.",
  hint: "Your hint was recorded.",
  proposed: "The bank was proposed. Your partner can confirm it.",
  banked: "Your cleared floors are banked.",
  opened: "The result is recorded.",
};

export function hasOutstanding(config: AppConfig, address: string, target: string, runId: string, action: string): boolean {
  return loadPending().some((entry) => inScope(entry, config, address) && entry.target === target && entry.runId === runId && entry.action === action);
}

function followPending(config: AppConfig, address: string): void {
  for (const entry of loadPending()) {
    if (inScope(entry, config, address)) start(config, entry);
  }
}

export function usePending(config: AppConfig, address: string): TxSheet | null {
  useSyncExternalStore(subscribe, () => version, () => version);
  useEffect(() => {
    followPending(config, address);
    const refresh = () => { followPending(config, address); changed(); };
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, [config, address]);
  return visibleEntry(config, address)?.[1].sheet ?? null;
}
