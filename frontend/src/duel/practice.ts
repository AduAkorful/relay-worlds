// A practice game on one screen, both seats taking turns. It follows the hall's Move
// (realms/kinds/duel/hall) with the rules port: nothing here is signed or sent.
// There is no clock and no draw offer, since one person plays both seats.
import type { DuelBoard, DuelHow, DuelMove } from "../chain/duel";
import { apply, checkMove, fromFen, inCheck, insufficient, legalMoves, toFen, uciOf, type Move, type Pos } from "./rules";
import { START_FEN } from "./DuelHall";

/** A clock that never runs out, so the hall's clock reads always say there is time. */
const NO_CLOCK = { move: 0, grace: 0, since: 0, deadline: Number.MAX_SAFE_INTEGER, closes: Number.MAX_SAFE_INTEGER, now: 0 };

export function newGame(): DuelBoard {
  return { fen: START_FEN, turn: "w", seat: "a", check: false, moves: [], clock: NO_CLOCK, drawOffer: "", result: null };
}

/** The hall's repetition key: pieces, side to move, castling, and en passant only when it can be taken. */
function key(p: Pos, legal: Move[]): string {
  const ep = legal.find((m) => m.ep);
  return p.board.join("") + p.turn + p.castle + (ep ? String(ep.to) : "-");
}

function keysOf(board: DuelBoard): string[] {
  let pos = fromFen(START_FEN)!;
  const keys = [key(pos, legalMoves(pos))];
  for (const move of board.moves) {
    const found = legalMoves(pos).find((m) => uciOf(m) === move.uci)!;
    pos = apply(pos, found);
    keys.push(key(pos, legalMoves(pos)));
  }
  return keys;
}

/** One move by the seat whose turn it is. Returns the next board, or the hall's refusal. */
export function move(board: DuelBoard, from: string, to: string, promo: string): DuelBoard | string {
  if (board.result) return "The game is over.";
  const pos = fromFen(board.fen);
  if (!pos) return "The board has a position this app cannot read.";
  const check = checkMove(pos, from, to, promo);
  if (!check.ok) return check.reason;
  const next = apply(pos, check.move);
  const nextLegal = legalMoves(next);
  const mover = board.seat as "a" | "b";
  const captured = check.move.cap ? check.move.cap : "";
  const moves: DuelMove[] = [...board.moves, { uci: uciOf(check.move), san: check.san, captured }];
  const after: DuelBoard = { ...board, fen: toFen(next), turn: next.turn, seat: mover === "a" ? "b" : "a", check: inCheck(next), moves, drawOffer: "" };
  const keys = keysOf(after);
  const last = keys[keys.length - 1]!;
  let how: DuelHow | "" = "";
  let winner: "a" | "b" | "" = "";
  if (nextLegal.length === 0 && inCheck(next)) { how = "mate"; winner = mover; }
  else if (nextLegal.length === 0) how = "stalemate";
  else if (insufficient(next)) how = "material";
  else if (keys.filter((k) => k === last).length >= 3) how = "repetition";
  else if (next.half >= 100) how = "fifty";
  return how ? { ...after, seat: "", result: { winner, how, at: moves.length } } : after;
}

/** The seat to move resigns, and the other wins. */
export function resign(board: DuelBoard): DuelBoard | string {
  if (board.result || !board.seat) return "The game is over.";
  return { ...board, seat: "", result: { winner: board.seat === "a" ? "b" : "a", how: "resign", at: board.moves.length } };
}
