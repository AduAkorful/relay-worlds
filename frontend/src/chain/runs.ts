import type { AppConfig } from "../config";
import { isPackagePath } from "../config";
import { canonicalRunId, canonicalWorldId, isAccountAddress, queryString } from "../gno";

export type RunRow = { id: string };

export type ListedRun = {
  id: string;
  world: string;
  tier: string;
  split: boolean;
  seat: "a" | "b";
  accepted: boolean;
  created: number;
};

/** The newest run in `RunsOf`. An empty list means the create has not landed yet. */
export function newestRun(json: string): RunRow | null {
  const rows = parseRunList(json);
  if (rows.length === 0) return null;
  return { id: runId(rows[0]?.id) };
}

/** One wallet's runs, newest first, as the Lobby writes them. */
export function parseRuns(json: string): ListedRun[] {
  return parseRunList(json).map((entry) => {
    const world = typeof entry.world === "string" ? entry.world : "";
    const tier = typeof entry.tier === "string" ? entry.tier : "";
    const seat = entry.seat === "a" || entry.seat === "b" ? entry.seat : "";
    const created = typeof entry.created === "number" && Number.isInteger(entry.created) ? entry.created : -1;
    if (!canonicalWorldId(world)) throw new Error("The run list names a world this app cannot open.");
    if (!/^[a-z0-9-]+$/.test(tier)) throw new Error("The run list names a tier this app cannot open.");
    if (seat !== "a" && seat !== "b") throw new Error("The run list has a seat this app cannot read.");
    if (typeof entry.split !== "boolean" || typeof entry.accepted !== "boolean") throw new Error("The run list has a flag this app cannot read.");
    if (!Number.isSafeInteger(created) || created < 0) throw new Error("The run list has a height this app cannot read.");
    return { id: runId(entry.id), world, tier, split: entry.split, seat, accepted: entry.accepted, created };
  });
}

function parseRunList(json: string): Record<string, unknown>[] {
  let value: unknown;
  try {
    value = JSON.parse(json) as unknown;
  } catch {
    throw new Error("The run list is not valid JSON.");
  }
  if (!Array.isArray(value)) throw new Error("The run list is not a list.");
  return value.map((entry) => {
    if (!isRecord(entry)) throw new Error("The run list has a row this app cannot read.");
    return entry;
  });
}

function runId(value: unknown): string {
  const id = typeof value === "number" && Number.isSafeInteger(value) ? String(value) : typeof value === "string" ? value : "";
  if (!canonicalRunId(id)) throw new Error("The run list has an id this app cannot open.");
  return id;
}

function quoted(address: string): string {
  return `"${address}"`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function newestRunOf(config: AppConfig, lobby: string, address: string, signal?: AbortSignal): Promise<RunRow | null> {
  if (!isPackagePath(lobby) || !isAccountAddress(address)) throw new Error("That run list cannot be read.");
  return newestRun(await queryString(config, `${lobby}.RunsOf(address(${quoted(address)}), 0, 1)`, signal));
}

export async function readRuns(config: AppConfig, lobby: string, address: string, signal?: AbortSignal, incoming = false, offset = 0): Promise<ListedRun[]> {
  if (!isPackagePath(lobby) || !isAccountAddress(address)) throw new Error("That run list cannot be read.");
  if (!Number.isSafeInteger(offset) || offset < 0) throw new Error("That page cannot be read.");
  const method = incoming ? "IncomingOf" : "RunsOf";
  return parseRuns(await queryString(config, `${lobby}.${method}(address(${quoted(address)}), ${offset}, 50)`, signal));
}
