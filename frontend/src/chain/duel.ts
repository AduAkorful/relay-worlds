import type { AppConfig } from "../config";
import { isPackagePath } from "../config";
import { canonicalRunId, queryString } from "../gno";
import { readCount } from "./progress";

export type DuelMove = { uci: string; san: string; captured: string };

/** Every second is block time, as the hall reads it. */
export type DuelClock = { move: number; grace: number; since: number; deadline: number; closes: number; now: number };

export type DuelHow = "mate" | "time" | "resign" | "agreed" | "stalemate" | "material" | "repetition" | "fifty";

export type DuelResult = { winner: "a" | "b" | ""; how: DuelHow; at: number };

export type DuelBoard = {
  fen: string;
  turn: "w" | "b";
  /** The seat to move, or "" once the game is over. */
  seat: "a" | "b" | "";
  check: boolean;
  moves: DuelMove[];
  clock: DuelClock;
  drawOffer: "a" | "b" | "";
  result: DuelResult | null;
};

const hows: DuelHow[] = ["mate", "time", "resign", "agreed", "stalemate", "material", "repetition", "fifty"];
const decisive: DuelHow[] = ["mate", "time", "resign"];
const square = "[a-h][1-8]";
const uciPattern = new RegExp(`^${square}${square}[qrbn]?$`);
const capturedPattern = /^[pnbrq]?$/;

/** The hall's `Board(runID)`, or the `detail` of the run's floor. Anything else is refused. */
export function parseDuelBoard(json: string): DuelBoard {
  let value: unknown;
  try {
    value = JSON.parse(json) as unknown;
  } catch {
    throw new Error("The board is not valid JSON.");
  }
  if (!isRecord(value)) throw new Error("The board is not an object.");
  const fen = typeof value.fen === "string" ? value.fen : "";
  if (!validFen(fen)) throw new Error("The board has a position this app cannot read.");
  if (value.turn !== "w" && value.turn !== "b") throw new Error("The board has a turn this app cannot read.");
  if (value.turn !== fen.split(" ")[1]) throw new Error("The board's turn does not match its position.");
  if (value.seat !== "a" && value.seat !== "b" && value.seat !== "") throw new Error("The board has a seat this app cannot read.");
  if (typeof value.check !== "boolean") throw new Error("The board has a check flag this app cannot read.");
  if (!Array.isArray(value.moves)) throw new Error("The board has a move list this app cannot read.");
  if (value.drawOffer !== "a" && value.drawOffer !== "b" && value.drawOffer !== "") throw new Error("The board has a draw offer this app cannot read.");
  const moves = value.moves.map(parseMove);
  const clock = parseClock(value.clock);
  const result = value.result === null ? null : parseResultField(value.result);
  // While the game is on, a seat moves. Once it is over, none does.
  if ((result === null) !== (value.seat !== "")) throw new Error("The board's seat does not match its result.");
  return { fen, turn: value.turn, seat: value.seat, check: value.check, moves, clock, drawOffer: value.drawOffer, result };
}

/** The seat that plays white is always Player A. */
export function colourOf(seat: "a" | "b"): "white" | "black" {
  return seat === "a" ? "white" : "black";
}

export async function readDuelBoard(config: AppConfig, hall: string, runId: string, signal?: AbortSignal): Promise<DuelBoard> {
  if (!isPackagePath(hall) || !canonicalRunId(runId)) throw new Error("That board cannot be read.");
  return parseDuelBoard(await queryString(config, `${hall}.Board(${runId})`, signal));
}

function parseMove(value: unknown): DuelMove {
  if (!isRecord(value)) throw new Error("The board has a move this app cannot read.");
  const uci = typeof value.uci === "string" ? value.uci : "";
  const san = typeof value.san === "string" ? value.san : "";
  const captured = typeof value.captured === "string" ? value.captured : "-";
  if (!uciPattern.test(uci) || !san || san.length > 10 || !capturedPattern.test(captured)) throw new Error("The board has a move this app cannot read.");
  return { uci, san, captured };
}

function parseClock(value: unknown): DuelClock {
  if (!isRecord(value)) throw new Error("The board has no clock.");
  const read = (key: string) => readCount(value[key], "clock time", "board");
  const clock = { move: read("move"), grace: read("grace"), since: read("since"), deadline: read("deadline"), closes: read("closes"), now: read("now") };
  if (clock.move < 1 || clock.deadline !== clock.since + clock.move || clock.closes !== clock.deadline + clock.grace) {
    throw new Error("The board's clock does not add up.");
  }
  return clock;
}

function parseResultField(value: unknown): DuelResult {
  if (!isRecord(value)) throw new Error("The board has a result this app cannot read.");
  if (!hows.includes(value.how as DuelHow)) throw new Error("The board has an ending this app cannot read.");
  const how = value.how as DuelHow;
  if (value.winner !== "a" && value.winner !== "b" && value.winner !== "") throw new Error("The board has a winner this app cannot read.");
  // The record refuses a winner on a drawn ending and a draw on a decisive one. So does this read.
  if (decisive.includes(how) !== (value.winner !== "")) throw new Error("The board's winner does not match how the game ended.");
  return { winner: value.winner, how, at: readCount(value.at, "end time", "board") };
}

function validFen(fen: string): boolean {
  const parts = fen.split(" ");
  if (parts.length !== 6) return false;
  const ranks = parts[0]!.split("/");
  if (ranks.length !== 8) return false;
  for (const rank of ranks) {
    let files = 0;
    for (const ch of rank) {
      if (/[1-8]/.test(ch)) files += Number(ch);
      else if (/[pnbrqkPNBRQK]/.test(ch)) files += 1;
      else return false;
    }
    if (files !== 8) return false;
  }
  return /^[wb]$/.test(parts[1]!) && /^(-|K?Q?k?q?)$/.test(parts[2]!) && parts[2] !== "" && /^(-|[a-h][36])$/.test(parts[3]!) && /^\d+$/.test(parts[4]!) && /^[1-9]\d*$/.test(parts[5]!);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
