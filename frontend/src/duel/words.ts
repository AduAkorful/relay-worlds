// The Duel's words for a game's state, shared by the hall, My runs and the replay.

import type { DuelBoard } from "../chain/duel";
import { PIECE_NAMES, type PieceKind } from "./pieces";

export const ARMY_NAME = { a: "Dawn", b: "Dusk" } as const;

/** The seat's army, as a row or a card names it. */
export function armyLine(seat: "a" | "b"): string {
  return seat === "a" ? "Dawn, white" : "Dusk, black";
}

/** How the game ended, in the hall's voice, for the heading under the board. */
export function endingLine(board: Pick<DuelBoard, "result">): string {
  const result = board.result;
  if (!result) return "";
  const winner = result.winner ? ARMY_NAME[result.winner] : "";
  switch (result.how) {
    case "mate": return `Checkmate. ${winner} wins.`;
    case "time": return `${winner} wins on time.`;
    case "resign": return `${winner === "Dawn" ? "Dusk" : "Dawn"} yields. ${winner} wins.`;
    case "agreed": return "A draw, by agreement.";
    case "stalemate": return "A draw. The king to move has nowhere to go and is not in check.";
    case "material": return "A draw. Neither side can mate.";
    case "repetition": return "A draw. The same position came three times.";
    case "fifty": return "A draw. Fifty moves without a capture or a pawn move.";
  }
}

/**
 * One move in plain words, for the chronicle: who moved what where, what it took, and check.
 * The pieces' own voices stay in the battle's speech bubbles, so the log reads as a record.
 */
export function moveLine(seat: "a" | "b", piece: PieceKind, uci: string, taken: PieceKind | null, check: boolean): string {
  const army = ARMY_NAME[seat];
  const to = uci.slice(2, 4);
  const promoted = uci.length === 5 ? PIECE_NAMES[uci[4] as PieceKind] : "";
  let line: string;
  if (piece === "k" && Math.abs(uci.charCodeAt(2) - uci.charCodeAt(0)) === 2) line = `${army} castles on the ${uci[2] === "g" ? "king's" : "queen's"} side.`;
  else if (promoted) line = `${army}'s pawn ${taken ? `takes the ${PIECE_NAMES[taken]} on ${to}` : `reaches ${to}`} and becomes a ${promoted}.`;
  else if (taken) line = `${army}'s ${PIECE_NAMES[piece]} takes the ${PIECE_NAMES[taken]} on ${to}.`;
  else line = `${army}'s ${PIECE_NAMES[piece]} to ${to}.`;
  return check ? `${line} Check.` : line;
}

/** How a game ended, under a title that already names the winner. */
export function howLine(board: Pick<DuelBoard, "result">): string {
  switch (board.result?.how) {
    case undefined: return "";
    case "mate": return "By checkmate.";
    case "time": return "On time.";
    case "resign": return `${board.result.winner === "a" ? "Dusk" : "Dawn"} resigned.`;
    case "agreed": return "By agreement.";
    case "stalemate": return "Stalemate. The king to move has nowhere to go and is not in check.";
    case "material": return "Neither side can mate.";
    case "repetition": return "The same position came three times.";
    case "fifty": return "Fifty moves without a capture or a pawn move.";
  }
}

/** One line for a list of games: whose move it is, or how it ended. */
export function stateLine(board: Pick<DuelBoard, "result" | "seat" | "clock">, seat: "a" | "b" | ""): string {
  if (board.result) return endingLine(board);
  if (!board.seat) return "";
  // The board's own block time: past the grace, the game waits only for a claim.
  if (board.clock.now > board.clock.closes) {
    if (seat) return board.seat === seat ? "Your time ran out" : "Their time ran out. Claim the game";
    return `${ARMY_NAME[board.seat]}'s time ran out`;
  }
  if (seat) return board.seat === seat ? "Your move" : "Their move";
  return `${ARMY_NAME[board.seat]} to move`;
}
