import type { AppConfig } from "../config";
import { isPackagePath } from "../config";
import { canonicalRunId, queryString, queryStringAt } from "../gno";
import { readCount } from "./progress";

export type Tree = "apple" | "cherry" | "pine" | "hive";
export type Weather = "fair" | "frost" | "flood" | "drought";

export type Mound = {
  /** The mound's spot on the lattice, row by row: column is slot % cols, row is slot / cols. */
  slot: number;
  /** 0 to 63, for drawing only: the low three bits nudge across, the high three down. */
  nudge: number;
  /** Beside the stream when the hillside was drawn. */
  wet: boolean;
  /** A drought dried this mound's stretch for good. */
  dried: boolean;
  /** Frost halved this mound's cherry for good. */
  frostbit: boolean;
  tree: Tree | "";
  grown: number;
  /** The mounds this one's footpaths lead to, by index. */
  paths: number[];
};

export type Season = { weather: Weather; place: string; hits: number[] };

export type Hillside = {
  cols: number;
  rows: number;
  /** Plantings so far, 0 to 16. */
  turn: number;
  /** 1 to 8. It stays 8 once the harvest is in. */
  season: number;
  /** The seat to plant, or "" once the harvest is in. */
  seat: "a" | "b" | "";
  /** Per column, the stream runs between row stream[c] - 1 and row stream[c]. */
  stream: number[];
  mounds: Mound[];
  hands: { a: Tree[]; b: Tree[] };
  bag: number;
  almanac: Season[];
  /** What each finished season's weather did, in the realm's words. */
  reports: string[];
  harvest: number;
  /** The block of the sixteenth planting, 0 until then. */
  harvestedAt: number;
};

export const SEASONS = 8;
export const PLANTINGS = SEASONS * 2;
const HAND = 3;
const trees: Tree[] = ["apple", "cherry", "pine", "hive"];
const weathers: Weather[] = ["fair", "frost", "flood", "drought"];

/** Odd seasons start with Player A and even seasons with Player B, as `orchard.SeatFor` does. */
export function seatFor(turn: number): "a" | "b" {
  const season = Math.floor(turn / 2) + 1;
  const first = season % 2 === 1 ? "a" : "b";
  const second = first === "a" ? "b" : "a";
  return turn % 2 === 0 ? first : second;
}

/** The hillside's `Hillside(runID)`, or the `detail` of the run's floor. Anything that does not add up is refused. */
export function parseHillside(json: string): Hillside {
  let value: unknown;
  try {
    value = JSON.parse(json) as unknown;
  } catch {
    throw new Error("The hillside is not valid JSON.");
  }
  if (!isRecord(value)) throw new Error("The hillside is not an object.");
  const count = (key: string, label: string) => readCount(value[key], label, "hillside");
  const cols = count("cols", "width");
  const rows = count("rows", "depth");
  if (cols < 2 || rows < 2 || cols * rows > 64) throw new Error("The hillside has a size this app cannot draw.");
  const turn = count("turn", "planting count");
  if (turn > PLANTINGS) throw new Error("The hillside has a planting count this app cannot read.");
  const season = count("season", "season");
  if (season !== Math.min(Math.floor(turn / 2) + 1, SEASONS)) throw new Error("The hillside's season does not match its plantings.");
  const seat = value.seat;
  if (seat !== "a" && seat !== "b" && seat !== "") throw new Error("The hillside has a seat this app cannot read.");
  if (seat !== (turn < PLANTINGS ? seatFor(turn) : "")) throw new Error("The hillside's seat does not match its plantings.");

  if (!Array.isArray(value.stream) || value.stream.length !== cols) throw new Error("The hillside has a stream this app cannot read.");
  const stream = value.stream.map((at) => {
    const row = readCount(at, "stream row", "hillside");
    if (row < 1 || row > rows - 1) throw new Error("The hillside has a stream this app cannot read.");
    return row;
  });

  if (!Array.isArray(value.mounds) || value.mounds.length < 2 || value.mounds.length > cols * rows) {
    throw new Error("The hillside has mounds this app cannot read.");
  }
  const mounds = value.mounds.map((entry) => parseMound(entry, cols, rows, value.mounds as unknown[]));
  mounds.forEach((mound, i) => {
    if (i > 0 && mound.slot <= mounds[i - 1]!.slot) throw new Error("The hillside has mounds out of order.");
    // Wet means beside the stream when drawn: the row just above or just below it.
    const col = mound.slot % cols;
    const row = Math.floor(mound.slot / cols);
    if (mound.wet !== (row === stream[col]! - 1 || row === stream[col])) throw new Error("The hillside's stream does not match its mounds.");
    for (const j of mound.paths) {
      if (j === i || !mounds[j]!.paths.includes(i)) throw new Error("The hillside has a footpath that goes one way only.");
    }
  });
  const planted = mounds.filter((m) => m.tree !== "").length;
  // A flood can wash a hive away, so there can be fewer trees than plantings, never more.
  if (planted > turn) throw new Error("The hillside has more trees than plantings.");

  const hands = isRecord(value.hands) ? value.hands : {};
  const handA = parseHand(hands.a);
  const handB = parseHand(hands.b);
  const bag = count("bag", "bag count");

  if (!Array.isArray(value.almanac) || value.almanac.length !== SEASONS) throw new Error("The hillside has an almanac this app cannot read.");
  const almanac = value.almanac.map((entry) => parseSeason(entry, mounds.length));
  if (almanac[0]!.weather !== "fair") throw new Error("The hillside's first season is not fair.");

  if (!Array.isArray(value.reports) || value.reports.length !== Math.floor(turn / 2)) {
    throw new Error("The hillside's season reports do not match its plantings.");
  }
  const reports = value.reports.map((report) => {
    if (typeof report !== "string" || !report || report.length > 300) throw new Error("The hillside has a season report this app cannot read.");
    return report;
  });

  const harvest = count("harvest", "harvest");
  if (harvest !== mounds.reduce((sum, m) => sum + m.grown, 0)) throw new Error("The hillside's harvest is not the sum of its mounds.");
  const harvestedAt = count("harvestedAt", "harvest block");
  if ((harvestedAt > 0) !== (turn === PLANTINGS)) throw new Error("The hillside's harvest block does not match its plantings.");

  return { cols, rows, turn, season, seat, stream, mounds, hands: { a: handA, b: handB }, bag, almanac, reports, harvest, harvestedAt };
}

export async function readHillside(config: AppConfig, hillside: string, runId: string, signal?: AbortSignal): Promise<Hillside> {
  if (!isPackagePath(hillside) || !canonicalRunId(runId)) throw new Error("That hillside cannot be read.");
  return parseHillside(await queryString(config, `${hillside}.Hillside(${runId})`, signal));
}

export type OrchardRoom = "orchard" | "finale" | "ended";

/** The hillside and its open room, for a run row: still planting, harvested, or ended on the budget. */
export async function readOrchardRow(config: AppConfig, hillside: string, runId: string, signal?: AbortSignal): Promise<{ hillside: Hillside; room: OrchardRoom }> {
  if (!isPackagePath(hillside) || !canonicalRunId(runId)) throw new Error("That hillside cannot be read.");
  const [doc, room] = await Promise.all([
    readHillside(config, hillside, runId, signal),
    queryStringAt(config, `${hillside}.Stage(${runId})`, 1, signal),
  ]);
  if (room !== "orchard" && room !== "finale" && room !== "ended") throw new Error("The hillside names a room this app cannot read.");
  return { hillside: doc, room };
}

/** The mound's column and row on the lattice. */
export function spotOf(hillside: Hillside, mound: Mound): { col: number; row: number } {
  return { col: mound.slot % hillside.cols, row: Math.floor(mound.slot / hillside.cols) };
}

/** Beside running water now: by the stream when drawn, and not dried since. */
export function byStream(mound: Mound): boolean {
  return mound.wet && !mound.dried;
}

function parseMound(entry: unknown, cols: number, rows: number, all: unknown[]): Mound {
  if (!isRecord(entry)) throw new Error("The hillside has a mound this app cannot read.");
  const slot = readCount(entry.slot, "mound", "hillside");
  if (slot >= cols * rows) throw new Error("The hillside has a mound off its lattice.");
  const nudge = readCount(entry.nudge, "mound nudge", "hillside");
  if (nudge > 63) throw new Error("The hillside has a mound nudge this app cannot read.");
  for (const key of ["wet", "dried", "frostbit"] as const) {
    if (typeof entry[key] !== "boolean") throw new Error("The hillside has a mound flag this app cannot read.");
  }
  const wet = entry.wet as boolean;
  const dried = entry.dried as boolean;
  const frostbit = entry.frostbit as boolean;
  if (dried && !wet) throw new Error("The hillside has a dried mound that was never by the stream.");
  const tree = entry.tree === "" ? "" : trees.includes(entry.tree as Tree) ? (entry.tree as Tree) : null;
  if (tree === null) throw new Error("The hillside has a tree this app cannot read.");
  // Frost only bites cherries, and nothing clears a cherry from its mound.
  if (frostbit && tree !== "cherry") throw new Error("The hillside has frost on a mound with no cherry.");
  const grown = readCount(entry.grown, "yield", "hillside");
  if (tree === "" && grown !== 0) throw new Error("The hillside has an empty mound that grows.");
  if (tree === "hive" && grown !== 0) throw new Error("The hillside has a hive that grows.");
  if (!Array.isArray(entry.paths) || entry.paths.length === 0) throw new Error("The hillside has a mound with no footpath.");
  const paths = entry.paths.map((j) => {
    const index = readCount(j, "footpath", "hillside");
    if (index >= all.length) throw new Error("The hillside has a footpath to a missing mound.");
    return index;
  });
  if (new Set(paths).size !== paths.length || paths.length > 4) throw new Error("The hillside has a mound with footpaths this app cannot read.");
  return { slot, nudge, wet, dried, frostbit, tree, grown, paths };
}

function parseHand(value: unknown): Tree[] {
  if (!Array.isArray(value) || value.length > HAND) throw new Error("The hillside has a pouch this app cannot read.");
  return value.map((name) => {
    if (!trees.includes(name as Tree)) throw new Error("The hillside has a seed packet this app cannot read.");
    return name as Tree;
  });
}

function parseSeason(entry: unknown, mounds: number): Season {
  if (!isRecord(entry)) throw new Error("The hillside has an almanac season this app cannot read.");
  if (!weathers.includes(entry.weather as Weather)) throw new Error("The hillside has weather this app cannot read.");
  const weather = entry.weather as Weather;
  const place = typeof entry.place === "string" ? entry.place : null;
  if (place === null || place.length > 60) throw new Error("The hillside has a place this app cannot read.");
  if (!Array.isArray(entry.hits)) throw new Error("The hillside has a weather zone this app cannot read.");
  const hits = entry.hits.map((j) => {
    const index = readCount(j, "weather zone", "hillside");
    if (index >= mounds) throw new Error("The hillside has a weather zone off its mounds.");
    return index;
  });
  if (weather === "fair" ? hits.length > 0 || place !== "" : hits.length === 0 || place === "") {
    throw new Error("The hillside has an almanac season this app cannot read.");
  }
  return { weather, place, hits };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
