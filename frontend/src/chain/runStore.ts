import { useEffect, useSyncExternalStore } from "react";
import type { AppConfig } from "../config";
import { isPackagePath } from "../config";
import { canonicalRunId, queryString, gnoQuote } from "../gno";
import { healthBlockMs } from "./health";
import { parseChainHead, parseProgress, pollWaitMs, type Progress } from "./progress";
import { parseResult, type RunResult } from "./record";

export type RunSnapshot = {
  pending: boolean;
  missing: boolean;
  error: string;
  progress: Progress | null;
  head: string;
  replay: string;
  result: RunResult | null;
  resultMissing: boolean;
  stale: boolean;
};

export type ReplaySnapshot = { pending: boolean; error: string; text: string };

const idleRun: RunSnapshot = {
  pending: true,
  missing: false,
  error: "",
  progress: null,
  head: "",
  replay: "",
  result: null,
  resultMissing: false,
  stale: false,
};

const idleReplay: ReplaySnapshot = { pending: true, error: "", text: "" };
const closedReplay: ReplaySnapshot = { pending: false, error: "", text: "" };

type RunEntry = {
  snapshot: RunSnapshot;
  listeners: Set<() => void>;
  users: number;
  timer: number;
  generation: number;
  attempt: number;
  abort: AbortController | null;
  config: AppConfig;
  hub: string;
  lobby: string;
  record: string;
  runId: string;
};

type ReplayEntry = {
  snapshot: ReplaySnapshot;
  listeners: Set<() => void>;
  users: number;
  timer: number;
  generation: number;
  attempt: number;
  abort: AbortController | null;
  config: AppConfig;
  expression: string;
};

const runs = new Map<string, RunEntry>();
const replays = new Map<string, ReplayEntry>();
let watching = false;

function hidden(): boolean {
  return typeof document !== "undefined" && document.hidden;
}

function watchVisibility() {
  if (watching || typeof document === "undefined") return;
  watching = true;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    for (const entry of runs.values()) if (entry.users > 0) kickRun(entry);
    for (const entry of replays.values()) if (entry.users > 0) kickReplay(entry);
  });
}

function call(path: string, name: string, args: string): string {
  if (!isPackagePath(path)) throw new Error("That package path cannot be read.");
  return `${path}.${name}(${args})`;
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && error.message.includes("Run does not exist");
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : "The run could not be read.";
}

function publishRun(entry: RunEntry, snapshot: RunSnapshot) {
  entry.snapshot = snapshot;
  entry.listeners.forEach((listener) => listener());
}

function publishReplay(entry: ReplayEntry, snapshot: ReplaySnapshot) {
  entry.snapshot = snapshot;
  entry.listeners.forEach((listener) => listener());
}

function scheduleRun(entry: RunEntry, wait: number) {
  window.clearTimeout(entry.timer);
  entry.timer = window.setTimeout(() => { if (entry.users > 0) void tickRun(entry); }, wait);
}

function scheduleReplay(entry: ReplayEntry, wait: number) {
  window.clearTimeout(entry.timer);
  entry.timer = window.setTimeout(() => { if (entry.users > 0) void tickReplay(entry); }, wait);
}

function kickRun(entry: RunEntry) {
  window.clearTimeout(entry.timer);
  void tickRun(entry);
}

function kickReplay(entry: ReplayEntry) {
  window.clearTimeout(entry.timer);
  void tickReplay(entry);
}

async function tickRun(entry: RunEntry) {
  const generation = ++entry.generation;
  if (hidden()) {
    scheduleRun(entry, pollWaitMs(0, true, healthBlockMs()));
    return;
  }
  entry.abort?.abort();
  const controller = new AbortController();
  entry.abort = controller;
  try {
    if (!canonicalRunId(entry.runId)) throw new Error("Run IDs are positive whole numbers.");
    const request = AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)]);
    const json = await queryString(entry.config, call(entry.hub, "Progress", entry.runId), request);
    const progress = parseProgress(json);
    if (generation !== entry.generation) return;
    const floor = progress.floor;
    const wantReplay = floor >= 1 && (progress.stage === "code" || progress.stage === "sequence" || progress.stage === "finale");
    const wantResult = progress.stage === "guest" || progress.stage === "complete" || progress.stage === "ended";
    const [replay, head, resultRead] = await Promise.all([
      wantReplay
        ? queryString(entry.config, call(entry.hub, "Replay", `${entry.runId}, ${floor}`), request).catch(() => "")
        : Promise.resolve(""),
      queryString(entry.config, call(entry.lobby, "Keys", entry.runId), request).then(parseChainHead).catch(() => ""),
      wantResult
        ? queryString(entry.config, call(entry.record, "Result", `${gnoQuote(entry.lobby)}, ${entry.runId}`), request)
          .then((json) => ({ result: parseResult(json), missing: false }))
          .catch((error: unknown) => ({ result: null, missing: isMissing(error) }))
        : Promise.resolve({ result: null, missing: false }),
    ]);
    if (generation !== entry.generation || controller.signal.aborted) return;
    entry.attempt = 0;
    publishRun(entry, { pending: false, missing: false, error: "", progress, head, replay, result: resultRead.result, resultMissing: resultRead.missing, stale: false });
    scheduleRun(entry, pollWaitMs(0, false, healthBlockMs()));
  } catch (error) {
    if (generation !== entry.generation || controller.signal.aborted) return;
    if (isMissing(error)) {
      entry.attempt = 0;
      publishRun(entry, { ...idleRun, pending: false, missing: true, error: "Run does not exist." });
      scheduleRun(entry, pollWaitMs(0, false, healthBlockMs()));
      return;
    }
    entry.attempt += 1;
    publishRun(entry, {
      ...entry.snapshot,
      pending: false,
      missing: false,
      error: message(error),
      stale: entry.snapshot.progress !== null,
    });
    scheduleRun(entry, pollWaitMs(entry.attempt, false, healthBlockMs()));
  }
}

async function tickReplay(entry: ReplayEntry) {
  const generation = ++entry.generation;
  if (hidden()) {
    scheduleReplay(entry, pollWaitMs(0, true, healthBlockMs()));
    return;
  }
  entry.abort?.abort();
  const controller = new AbortController();
  entry.abort = controller;
  try {
    const text = await queryString(entry.config, entry.expression, controller.signal);
    if (generation !== entry.generation || controller.signal.aborted) return;
    entry.attempt = 0;
    publishReplay(entry, { pending: false, error: "", text });
    scheduleReplay(entry, pollWaitMs(0, false, healthBlockMs()));
  } catch (error) {
    if (generation !== entry.generation || controller.signal.aborted) return;
    entry.attempt += 1;
    publishReplay(entry, { pending: false, error: message(error), text: entry.snapshot.text });
    scheduleReplay(entry, pollWaitMs(entry.attempt, false, healthBlockMs()));
  }
}

function runKey(config: AppConfig, hub: string, lobby: string, record: string, runId: string): string {
  return `${config.rpcUrl}\n${hub}\n${lobby}\n${record}\n${runId}`;
}

function ensureRun(id: string, config: AppConfig, hub: string, lobby: string, record: string, runId: string): RunEntry {
  let entry = runs.get(id);
  if (!entry) {
    entry = {
      snapshot: idleRun,
      listeners: new Set(),
      users: 0,
      timer: 0,
      generation: 0,
      attempt: 0,
      abort: null,
      config,
      hub,
      lobby,
      record,
      runId,
    };
    runs.set(id, entry);
  }
  entry.config = config;
  entry.hub = hub;
  entry.lobby = lobby;
  entry.record = record;
  entry.runId = runId;
  return entry;
}

export function useRun(config: AppConfig, hub: string, lobby: string, record: string, runId: string): RunSnapshot {
  const id = runKey(config, hub, lobby, record, runId);
  useEffect(() => {
    watchVisibility();
    const entry = ensureRun(id, config, hub, lobby, record, runId);
    entry.users += 1;
    if (entry.users === 1) void tickRun(entry);
    return () => {
      entry.users -= 1;
      if (entry.users <= 0) {
        entry.users = 0;
        entry.generation += 1;
        entry.abort?.abort();
        window.clearTimeout(entry.timer);
      }
    };
  }, [id, config, hub, lobby, record, runId]);
  return useSyncExternalStore(
    (listener) => {
      const entry = ensureRun(id, config, hub, lobby, record, runId);
      entry.listeners.add(listener);
      return () => entry.listeners.delete(listener);
    },
    () => runs.get(id)?.snapshot ?? idleRun,
    () => idleRun,
  );
}

export function useReplay(config: AppConfig, hub: string, runId: string, floor: number): ReplaySnapshot {
  const expression = isPackagePath(hub) && canonicalRunId(runId) && Number.isInteger(floor) && floor >= 1 && floor <= 999
    ? call(hub, "Replay", `${runId}, ${floor}`)
    : "";
  const id = `${config.rpcUrl}\n${expression}`;
  useEffect(() => {
    if (!expression) return;
    watchVisibility();
    let entry = replays.get(id);
    if (!entry) {
      entry = { snapshot: idleReplay, listeners: new Set(), users: 0, timer: 0, generation: 0, attempt: 0, abort: null, config, expression };
      replays.set(id, entry);
    }
    entry.config = config;
    entry.expression = expression;
    entry.users += 1;
    if (entry.users === 1) void tickReplay(entry);
    return () => {
      entry.users -= 1;
      if (entry.users <= 0) {
        entry.users = 0;
        entry.generation += 1;
        entry.abort?.abort();
        window.clearTimeout(entry.timer);
      }
    };
  }, [id, config, expression]);
  return useSyncExternalStore(
    (listener) => {
      if (!expression) return () => undefined;
      let entry = replays.get(id);
      if (!entry) {
        entry = { snapshot: idleReplay, listeners: new Set(), users: 0, timer: 0, generation: 0, attempt: 0, abort: null, config, expression };
        replays.set(id, entry);
      }
      entry.listeners.add(listener);
      return () => entry.listeners.delete(listener);
    },
    () => (expression ? replays.get(id)?.snapshot ?? idleReplay : closedReplay),
    () => idleReplay,
  );
}
