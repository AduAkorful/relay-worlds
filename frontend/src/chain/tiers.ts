import type { AppConfig } from "../config";
import { isPackagePath } from "../config";
import { queryString } from "../gno";
import { readCount } from "./progress";

export type TierRow = {
  id: string;
  floors: number;
  letters: number[];
  switches: number[];
  hintLevels: number;
  attempts: number;
  budget: number;
  splitDefault: boolean;
  splitLocked: boolean;
  /** A Duel tier's seconds for one move, or 0 for a world without a move clock. */
  moveSeconds: number;
  /** The grace after the move time, for signing and the block. 0 without a clock. */
  graceSeconds: number;
};

/** The Lobby `Tiers` array. Names and limits come from the chain. */
export function parseTiers(json: string): TierRow[] {
  let value: unknown;
  try {
    value = JSON.parse(json) as unknown;
  } catch {
    throw new Error("The tier table is not valid JSON.");
  }
  if (!Array.isArray(value) || value.length === 0) throw new Error("The tier table is empty.");
  return value.map((entry) => {
    if (!isRecord(entry)) throw new Error("The tier table has a row this app cannot read.");
    const id = typeof entry.id === "string" ? entry.id : "";
    if (!/^[a-z0-9-]+$/.test(id)) throw new Error("The tier table names a tier this app cannot open.");
    if (typeof entry.splitDefault !== "boolean" || typeof entry.splitLocked !== "boolean") {
      throw new Error("The tier table has a split flag this app cannot read.");
    }
    const floors = readCount(entry.floors, "floor count", "tier table");
    if (floors < 1) throw new Error("The tier table has a floor count this app cannot read.");
    const letters = counts(entry.letters, floors, "letter count");
    const switches = counts(entry.switches, floors, "switch count");
    const hintLevels = entry.hintLevels === undefined ? 0 : readCount(entry.hintLevels, "hint count", "tier table");
    const attempts = readCount(entry.attempts ?? 0, "attempt limit", "tier table");
    const budget = readCount(entry.budget ?? 0, "block budget", "tier table");
    // A clock is both fields or neither. A move time of 0 would make every move late.
    if ((entry.moveSeconds === undefined) !== (entry.graceSeconds === undefined)) throw new Error("The tier table has a move clock this app cannot read.");
    const moveSeconds = entry.moveSeconds === undefined ? 0 : readCount(entry.moveSeconds, "move time", "tier table");
    const graceSeconds = entry.graceSeconds === undefined ? 0 : readCount(entry.graceSeconds, "grace", "tier table");
    if (entry.moveSeconds !== undefined && moveSeconds < 1) throw new Error("The tier table has a move clock this app cannot read.");
    return { id, floors, letters, switches, hintLevels, attempts, budget, splitDefault: entry.splitDefault, splitLocked: entry.splitLocked, moveSeconds, graceSeconds };
  });
}

export async function readTiers(config: AppConfig, lobby: string, signal?: AbortSignal): Promise<TierRow[]> {
  if (!isPackagePath(lobby)) throw new Error("That package path cannot be read.");
  return parseTiers(await queryString(config, `${lobby}.Tiers()`, signal));
}

function counts(value: unknown, floors: number, name: string): number[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length !== floors) throw new Error(`The tier table has a ${name} this app cannot read.`);
  return value.map((item) => {
    const count = readCount(item, name, "tier table");
    if (count < 1) throw new Error(`The tier table has a ${name} this app cannot read.`);
    return count;
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** A clocked tier's terms, such as "60 seconds a move, then 10 seconds of grace." */
export function clockLine(tier: TierRow): string {
  return `${tier.moveSeconds} seconds a move, then ${tier.graceSeconds} seconds of grace.`;
}

/** The tier's name and its clock or floor count, for a picker. */
export function tierLabel(tier: TierRow): string {
  const name = tier.id.charAt(0).toUpperCase() + tier.id.slice(1);
  if (tier.moveSeconds) return `${name} · ${tier.moveSeconds} s a move`;
  return `${name} · ${tier.floors === 1 ? "1 floor" : `${tier.floors} floors`}`;
}

/** The rules a pair commits to, in one line, from the chain's tier row. */
export function tierSummary(tier: TierRow): string {
  if (tier.moveSeconds) return `${clockLine(tier)} Dawn moves first. No hints.`;
  const floors = `${tier.floors} ${tier.floors === 1 ? "floor" : "floors"}.`;
  const tries = tier.attempts ? `${tier.attempts} tries per room.` : "Unlimited tries.";
  const budget = tier.budget ? `${tier.budget} blocks per floor.` : "No block deadline.";
  const hints = tier.hintLevels ? `${tier.hintLevels} ${tier.hintLevels === 1 ? "hint" : "hints"} per room, each one costs score.` : "No hints.";
  return `${floors} ${tries} ${budget} ${hints}`;
}
