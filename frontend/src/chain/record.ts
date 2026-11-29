import { isPackagePath } from "../config";
import { readCount } from "./progress";

export type RunOutcome = "finished" | "banked" | "failed";

export type RunResult = {
  world: string;
  /** The Lobby that numbered this run. The record keeps each Lobby's runs apart. */
  lobby: string;
  runId: string;
  tier: string;
  split: boolean;
  seats: { a: string; b: string };
  banked: number;
  reached: number;
  outcome: RunOutcome;
  failed: string;
  acceptedAt: number;
  endedAt: number;
  elapsed: number;
  misses: number;
  hints: number;
  hintSum: number;
  score: number;
  floors: number;
  points: number;
  /** A versus world's winning seat, or "" for a draw and in every other world. */
  winner: "a" | "b" | "";
  /** How a versus game ended, or "" outside a versus world. */
  how: string;
  ranked: boolean;
  rank: number;
};

const outcomes: RunOutcome[] = ["finished", "banked", "failed"];

/** The record's `Result` object. */
export function parseResult(json: string): RunResult {
  let value: unknown;
  try {
    value = JSON.parse(json) as unknown;
  } catch {
    throw new Error("The result document is not valid JSON.");
  }
  if (!isRecord(value)) throw new Error("The result document is not an object.");
  const world = text(value.world);
  if (!/^[a-z0-9-]+$/.test(world)) throw new Error("The result document names a world this app cannot open.");
  const lobby = text(value.lobby);
  if (!isPackagePath(lobby)) throw new Error("The result document names a Lobby this app cannot read.");
  const runId = readCount(value.runID, "run", "result document");
  if (runId < 1) throw new Error("The result document has a run this app cannot open.");
  const tier = text(value.tier);
  if (!/^[a-z0-9-]+$/.test(tier)) throw new Error("The result document names a tier this app cannot open.");
  if (typeof value.split !== "boolean" || typeof value.ranked !== "boolean") throw new Error("The result document has a flag this app cannot read.");
  if (!outcomes.includes(value.outcome as RunOutcome)) throw new Error("The result document has an outcome this app cannot read.");
  const seats = isRecord(value.seats) ? value.seats : null;
  if (!seats) throw new Error("The result document is missing the seats.");
  const winner = value.winner === undefined ? "" : value.winner;
  if (winner !== "a" && winner !== "b" && winner !== "") throw new Error("The result document has a winner this app cannot read.");
  const how = value.how === undefined ? "" : value.how;
  if (typeof how !== "string" || !/^[a-z]*$/.test(how)) throw new Error("The result document has an ending this app cannot read.");
  if (winner && !how) throw new Error("The result document names a winner without an ending.");
  return {
    world,
    lobby,
    runId: String(runId),
    tier,
    split: value.split,
    seats: { a: text(seats.a), b: text(seats.b) },
    banked: readCount(value.banked, "banked count", "result document"),
    reached: readCount(value.reached, "reached count", "result document"),
    outcome: value.outcome as RunOutcome,
    failed: text(value.failed),
    acceptedAt: readCount(value.acceptedAt, "height", "result document"),
    endedAt: readCount(value.endedAt, "height", "result document"),
    elapsed: readCount(value.elapsed, "elapsed count", "result document"),
    misses: readCount(value.misses, "miss count", "result document"),
    hints: readCount(value.hints, "hint count", "result document"),
    hintSum: readCount(value.hintSum, "hint sum", "result document"),
    score: readCount(value.score, "score", "result document"),
    floors: value.floors === undefined ? 0 : readCount(value.floors, "floor count", "result document"),
    points: value.points === undefined ? 0 : readCount(value.points, "points", "result document"),
    winner,
    how,
    ranked: value.ranked,
    rank: readCount(value.rank, "rank", "result document"),
  };
}

/** The three stored ending codes, written as the sentences the rooms already use. */
export function failureSentence(failed: string): string {
  if (failed === "attempts") return "The attempt limit was reached.";
  if (failed === "budget") return "The block budget has passed.";
  if (failed === "keys") return "The keys are lost.";
  return failed;
}

/** How a versus game ended, as one sentence. The seats are named, never the wallets. */
/** `names` lets a world name its seats, as the Duel names Dawn and Dusk. */
export function versusLine(result: Pick<RunResult, "winner" | "how">, names: { a: string; b: string } = { a: "Player A", b: "Player B" }): string {
  const who = result.winner === "a" ? names.a : result.winner === "b" ? names.b : "";
  switch (result.how) {
    case "mate": return `${who} won by checkmate.`;
    case "time": return `${who} won on time.`;
    case "resign": return `${who} won by resignation.`;
    case "agreed": return "Drawn by agreement.";
    case "stalemate": return "Drawn by stalemate.";
    case "material": return "Drawn. Neither side can mate.";
    case "repetition": return "Drawn. The same position came three times.";
    case "fifty": return "Drawn. Fifty moves without a capture or a pawn move.";
    default: return result.how;
  }
}

export function resultLine(result: RunResult, names?: { a: string; b: string }): string {
  if (result.how) return versusLine(result, names);
  const tally = `${count(result.elapsed, "block", "blocks")}. ${count(result.misses, "miss", "misses")}. ${count(result.hints, "hint", "hints")}.`;
  // A failed run is never ranked, so its score is left out.
  if (result.outcome === "failed") return `Ended on floor ${result.reached}. ${failureSentence(result.failed)} ${tally}`;
  const name = result.outcome === "finished" ? "Finished" : "Banked";
  const rank = result.ranked && result.rank > 0 ? ` Rank ${result.rank}.` : "";
  return `${name}. Score ${result.score}. ${tally}${rank}`;
}

/**
 * The run that holds this pair's best result for the same tier and clue mode,
 * or "" when the record has none. The record ranks only that run.
 */
export function pairBestExpression(record: string, result: RunResult): string {
  const { a, b } = result.seats;
  if (!/^g1[0-9a-z]{38}$/.test(a) || !/^g1[0-9a-z]{38}$/.test(b) || !/^[a-z0-9-]+$/.test(result.tier)) return "";
  return `${record}.PairBest(address("${a}"), address("${b}"), "${result.tier}", ${result.split})`;
}

/** The pair's best run, or null when the record has none. */
export function pairBestRun(json: string): { lobby: string; runId: string } | null {
  const best = JSON.parse(json) as unknown;
  if (!isRecord(best) || best.runID === undefined) return null;
  const parsed = parseResult(json);
  return { lobby: parsed.lobby, runId: parsed.runId };
}

function count(value: number, one: string, many: string): string {
  return `${value} ${value === 1 ? one : many}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}
