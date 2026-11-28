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
      elapsed: readCount(entry.elapsed, "elapsed count", "board"),
    };
  });
}

export async function readBoard(config: AppConfig, record: string, tier: string, split: boolean, offset: number, signal?: AbortSignal): Promise<BoardRow[]> {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset >= 100 || !isPackagePath(record) || !/^[a-z0-9-]+$/.test(tier)) throw new Error("That board cannot be read.");
  return parseBoard(await queryString(config, `${record}.LeaderboardMode(${gnoQuote(tier)}, ${split}, ${offset}, 20)`, signal));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
