import { useEffect, useSyncExternalStore } from "react";
import type { AppConfig } from "../config";
import { getStatus } from "../gno";

export type HealthSnapshot = {
  down: boolean;
  pending: boolean;
  height: string;
  /** Seconds since the last successful status, or 0 when the node is answering. */
  ago: number;
  retryIn: number;
  network: string;
  mismatch: boolean;
  error: string;
};

const BACKOFF = [2, 4, 8, 15];

type Store = HealthSnapshot & { lastOk: number; downSince: number; blockMs: number; attempt: number; nextTryAt: number };

let configKey = "";
let timer = 0;
let sample = { height: "", timeMs: 0 };
let listeners = new Set<() => void>();
let store: Store = {
  down: false,
  pending: true,
  height: "",
  ago: 0,
  retryIn: 0,
  nextTryAt: 0,
  network: "",
  mismatch: false,
  error: "",
  lastOk: 0,
  downSince: 0,
  blockMs: 6_000,
  attempt: 0,
};

function emit() {
  listeners.forEach((listener) => listener());
}

function snapshot(): HealthSnapshot {
  const ago = store.down && store.lastOk ? Math.max(0, Math.floor((Date.now() - store.lastOk) / 1000)) : 0;
  const retryIn = store.down && store.nextTryAt ? Math.max(0, Math.ceil((store.nextTryAt - Date.now()) / 1000)) : 0;
  return {
    down: store.down,
    pending: store.pending,
    height: store.height,
    ago,
    retryIn,
    network: store.network,
    mismatch: store.mismatch,
    error: store.error,
  };
}

let published = snapshot();

function publish() {
  const next = snapshot();
  if (
    next.down === published.down && next.pending === published.pending && next.height === published.height &&
    next.ago === published.ago && next.retryIn === published.retryIn && next.network === published.network &&
    next.mismatch === published.mismatch && next.error === published.error
  ) return;
  published = next;
  emit();
}

function schedule(ms: number) {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => { void poll(); }, ms);
}

async function poll() {
  const current = configKey;
  const [rpcUrl, chainId] = current.split("\n");
  if (!rpcUrl || !chainId) return;
  try {
    const status = await getStatus(rpcUrl);
    if (configKey !== current) return;
    const timeMs = Date.parse(status.time);
    let blockMs = store.blockMs;
    if (sample.height && sample.height !== status.height && Number.isFinite(timeMs) && timeMs > sample.timeMs) {
      const steps = Number(status.height) - Number(sample.height);
      const delta = timeMs - sample.timeMs;
      if (steps > 0 && delta > 0) blockMs = Math.round(delta / steps);
    }
    if (Number.isFinite(timeMs)) sample = { height: status.height, timeMs };
    store = {
      ...store,
      down: false,
      pending: false,
      height: status.height,
      network: status.network,
      mismatch: status.network !== chainId,
      error: "",
      lastOk: Date.now(),
      downSince: 0,
      retryIn: 0,
      nextTryAt: 0,
      attempt: 0,
      blockMs,
    };
    publish();
    schedule(Math.min(15_000, Math.max(2_000, store.blockMs)));
  } catch (cause) {
    if (configKey !== current) return;
    const attempt = store.attempt;
    const wait = BACKOFF[Math.min(attempt, BACKOFF.length - 1)]!;
    store = {
      ...store,
      down: true,
      pending: false,
      error: cause instanceof Error ? cause.message : "The node could not be reached.",
      downSince: store.downSince || Date.now(),
      retryIn: wait,
      nextTryAt: Date.now() + wait * 1000,
      attempt: attempt + 1,
    };
    publish();
    schedule(wait * 1000);
  }
}

export function startHealth(config: AppConfig) {
  const key = `${config.rpcUrl}\n${config.chainId}`;
  if (key === configKey) return;
  configKey = key;
  sample = { height: "", timeMs: 0 };
  store = { ...store, down: false, pending: true, height: "", network: "", mismatch: false, error: "", lastOk: 0, downSince: 0, retryIn: 0, nextTryAt: 0, attempt: 0 };
  publish();
  void poll();
}

export function subscribeHealth(listener: () => void) {
  listeners.add(listener);
  const beat = window.setInterval(publish, 1000);
  return () => {
    listeners.delete(listener);
    window.clearInterval(beat);
  };
}

export function healthSnapshot(): HealthSnapshot {
  return published;
}

/** The measured block interval, clamped to the same 2–15s window the status poll uses. */
export function healthBlockMs(): number {
  return Math.min(15_000, Math.max(2_000, store.blockMs));
}

export function useHealth(config: AppConfig): HealthSnapshot {
  useEffect(() => { startHealth(config); }, [config]);
  return useSyncExternalStore(subscribeHealth, healthSnapshot, healthSnapshot);
}

export const nodePauseHint = "Actions are paused until the node is back.";
