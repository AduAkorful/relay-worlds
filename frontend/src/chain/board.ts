import type { AppConfig } from "../config";
import { isPackagePath } from "../config";
import { canonicalRunId, gnoQuote, queryString } from "../gno";
import { readCount } from "./progress";

export type BoardRow = {
  rank: number;
  /** The Lobby that numbered the run. Only the world's current Lobby has run pages. */
  lobby: string;
  runId: string;
  tier: string;
  seats: { a: string; b: string };
  banked: number;
  score: number;
  /** A world's own score, such as Orchard's harvest. 0 in a world without points. */
  points: number;
  elapsed: number;
};

/** One tier of the record's `Leaderboard`. */
export function parseBoard(json: string): BoardRow[] {
  let value: unknown;
  try {
    value = JSON.parse(json) as unknown;
  } catch {
    throw new Error("The board is not valid JSON.");
  }
  if (!Array.isArray(value)) throw new Error("The board is not a list.");
  return value.map((entry) => {
    if (!isRecord(entry) || !isRecord(entry.seats)) throw new Error("The board has a row this app cannot read.");
    const lobby = typeof entry.lobby === "string" ? entry.lobby : "";
    if (!isPackagePath(lobby)) throw new Error("The board names a Lobby this app cannot read.");
    const id = readCount(entry.runID, "run", "board");
    if (!canonicalRunId(String(id))) throw new Error("The board has a run this app cannot open.");
    const tier = typeof entry.tier === "string" ? entry.tier : "";
    if (!/^[a-z0-9-]+$/.test(tier)) throw new Error("The board names a tier this app cannot open.");
    const a = typeof entry.seats.a === "string" ? entry.seats.a : "";
    const b = typeof entry.seats.b === "string" ? entry.seats.b : "";
    if (!a || !b) throw new Error("The board is missing a seat.");
    return {
      rank: readCount(entry.rank, "rank", "board"),
      lobby,
      runId: String(id),
      tier,
      seats: { a, b },
      banked: readCount(entry.banked, "banked count", "board"),
      score: readCount(entry.score, "score", "board"),
      points: entry.points === undefined ? 0 : readCount(entry.points, "points", "board"),
      elapsed: readCount(entry.elapsed, "elapsed count", "board"),
    };
  });
}

export async function readBoard(config: AppConfig, record: string, tier: string, split: boolean, offset: number, signal?: AbortSignal): Promise<BoardRow[]> {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset >= 100 || !isPackagePath(record) || !/^[a-z0-9-]+$/.test(tier)) throw new Error("That board cannot be read.");
  return parseBoard(await queryString(config, `${record}.LeaderboardMode(${gnoQuote(tier)}, ${split}, ${offset}, 20)`, signal));
}

export type StandingRow = { rank: number; player: string; wins: number; draws: number; losses: number; points: number };

/** One row of a versus world's table of players. `StandingOf` gives rank 0. */
function parseStanding(entry: unknown): StandingRow {
  if (!isRecord(entry)) throw new Error("The table has a row this app cannot read.");
  const player = typeof entry.player === "string" ? entry.player : "";
  if (!/^g1[0-9a-z]{38}$/.test(player)) throw new Error("The table names a player this app cannot read.");
  const row = {
    rank: readCount(entry.rank, "rank", "table"),
    player,
    wins: readCount(entry.wins, "win count", "table"),
    draws: readCount(entry.draws, "draw count", "table"),
    losses: readCount(entry.losses, "loss count", "table"),
    points: readCount(entry.points, "points", "table"),
  };
  // A win is two points and a draw one. A row that says otherwise is not the record's.
  if (row.points !== 2 * row.wins + row.draws) throw new Error("The table has a row whose points do not add up.");
  return row;
}

/** One tier of the record's `Standings`. */
export function parseStandings(json: string): StandingRow[] {
  let value: unknown;
  try {
    value = JSON.parse(json) as unknown;
  } catch {
    throw new Error("The table is not valid JSON.");
  }
  if (!Array.isArray(value)) throw new Error("The table is not a list.");
  return value.map(parseStanding);
}

/** One player's row, or null before their first game in that tier. */
export function parseStandingOf(json: string): StandingRow | null {
  let value: unknown;
  try {
    value = JSON.parse(json) as unknown;
  } catch {
    throw new Error("The player's row is not valid JSON.");
  }
  if (isRecord(value) && Object.keys(value).length === 0) return null;
  return parseStanding(value);
}

export async function readStandings(config: AppConfig, record: string, tier: string, offset: number, signal?: AbortSignal): Promise<StandingRow[]> {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset >= 1000 || !isPackagePath(record) || !/^[a-z0-9-]+$/.test(tier)) throw new Error("That table cannot be read.");
  return parseStandings(await queryString(config, `${record}.Standings(${gnoQuote(tier)}, ${offset}, 20)`, signal));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
