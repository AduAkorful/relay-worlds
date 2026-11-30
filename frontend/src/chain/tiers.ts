import type { AppConfig } from "../config";
import { isPackagePath } from "../config";
import { queryString } from "../gno";
import { isRecord, readCount } from "./json";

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
  /** An Orchard tier's hillside, or null for a world without one. */
  orchard: OrchardTerms | null;
};

/** An Orchard tier's terms: the lattice, its mounds, the seasons and the weather after season 1. */
export type OrchardTerms = { cols: number; rows: number; mounds: number; seasons: number; frost: number; flood: number; drought: number };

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
    const orchard = entry.seasons === undefined ? null : orchardTerms(entry);
    if (orchard && (moveSeconds || entry.splitDefault || floors !== 1)) throw new Error("The tier table has an orchard row this app cannot read.");
    return { id, floors, letters, switches, hintLevels, attempts, budget, splitDefault: entry.splitDefault, splitLocked: entry.splitLocked, moveSeconds, graceSeconds, orchard };
  });
}

export async function readTiers(config: AppConfig, lobby: string, signal?: AbortSignal): Promise<TierRow[]> {
  if (!isPackagePath(lobby)) throw new Error("That package path cannot be read.");
  return parseTiers(await queryString(config, `${lobby}.Tiers()`, signal));
}

function orchardTerms(entry: Record<string, unknown>): OrchardTerms {
  const read = (value: unknown, name: string) => readCount(value, name, "tier table");
  const grid = entry.grid;
  if (!Array.isArray(grid) || grid.length !== 2) throw new Error("The tier table has a hillside this app cannot read.");
  const cols = read(grid[0], "hillside width");
  const rows = read(grid[1], "hillside depth");
  const mounds = read(entry.mounds, "mound count");
  const seasons = read(entry.seasons, "season count");
  const weather = isRecord(entry.weather) ? entry.weather : null;
  if (!weather || cols < 2 || rows < 2 || mounds < 2 || mounds > cols * rows || seasons < 2) {
    throw new Error("The tier table has a hillside this app cannot read.");
  }
  const frost = read(weather.frost, "frost count");
  const flood = read(weather.flood, "flood count");
  const drought = read(weather.drought, "drought count");
  // Season 1 is always fair, so at most seasons - 1 of them bring weather.
  if (frost + flood + drought > seasons - 1) throw new Error("The tier table has weather this app cannot read.");
  return { cols, rows, mounds, seasons, frost, flood, drought };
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


/** A clocked tier's terms, such as "60 seconds a move, then 10 seconds of grace." */
export function clockLine(tier: TierRow): string {
  return `${tier.moveSeconds} seconds a move, then ${tier.graceSeconds} seconds of grace.`;
}

/** A tier id as a name: "gentle" is "Gentle". */
export function tierName(id: string): string {
  return id ? id.charAt(0).toUpperCase() + id.slice(1) : "Tier";
}

/** The tier's name and its clock or floor count, for a picker. */
export function tierLabel(tier: TierRow): string {
  const name = tierName(tier.id);
  if (tier.moveSeconds) return `${name} · ${tier.moveSeconds} s a move`;
  if (tier.orchard) return `${name} · ${tier.orchard.mounds} mounds`;
  return `${name} · ${tier.floors === 1 ? "1 floor" : `${tier.floors} floors`}`;
}

/** The rules a pair commits to, in one line, from the chain's tier row. */
export function tierSummary(tier: TierRow): string {
  if (tier.moveSeconds) return `${clockLine(tier)} Dawn moves first. No hints.`;
  if (tier.orchard) return orchardSummary(tier, tier.orchard);
  const floors = `${tier.floors} ${tier.floors === 1 ? "floor" : "floors"}.`;
  const tries = tier.attempts ? `${tier.attempts} tries per room.` : "Unlimited tries.";
  const budget = tier.budget ? `${tier.budget} blocks per floor.` : "No block deadline.";
  const hints = tier.hintLevels ? `${tier.hintLevels} ${tier.hintLevels === 1 ? "hint" : "hints"} per room, each one costs score.` : "No hints.";
  return `${floors} ${tries} ${budget} ${hints}`;
}

/** An Orchard tier's terms, such as "20 mounds over 8 seasons. 2 frosts, … in the almanac from the start. 240 blocks to bring in the harvest." */
export function orchardSummary(tier: TierRow, terms: OrchardTerms): string {
  const parts = [plural(terms.frost, "frost", "frosts"), plural(terms.flood, "flood", "floods"), plural(terms.drought, "drought", "droughts")].filter(Boolean);
  const weather = parts.length === 0 ? "Fair weather all year." : `${joinAnd(parts)}, in the almanac from the start.`;
  const budget = tier.budget ? `${tier.budget} blocks to bring in the harvest.` : "No block deadline.";
  return `${terms.mounds} mounds over ${terms.seasons} seasons. ${weather.charAt(0).toUpperCase()}${weather.slice(1)} ${budget}`;
}

function plural(n: number, one: string, many: string): string {
  return n === 0 ? "" : `${n} ${n === 1 ? one : many}`;
}

function joinAnd(parts: string[]): string {
  return parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** A world whose runs are always open: the Duel (a move clock) and Orchard (a hillside). There is no clue to split. */
export function isOpenTier(tier: TierRow): boolean {
  return tier.moveSeconds > 0 || tier.orchard !== null;
}

/** An Orchard tier's budget, as the start card and the invitation say it. */
export function budgetLine(tier: TierRow): string {
  return tier.budget ? `${tier.budget} blocks from acceptance` : "No block deadline";
}

/** The facts an Orchard invitation lists, for the seat that signs it. */
export function orchardFacts(tier: TierRow, terms: OrchardTerms, seat: "a" | "b"): [string, string][] {
  return [
    ["Hillside", `${terms.mounds} mounds, ${terms.seasons} seasons`],
    ["Budget", budgetLine(tier)],
    ["You plant", seat === "a" ? "First in odd seasons" : "First in even seasons"],
  ];
}
