// What each side has taken, read from the position alone, and who is ahead in material.

import type { PieceKind } from "./pieces";

const START: Record<Exclude<PieceKind, "k">, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const ORDER = ["p", "n", "b", "r", "q"] as const;
export const VALUE: Record<PieceKind, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export type Material = {
  /** Pieces each army has taken from the other, smallest first. */
  taken: { dawn: PieceKind[]; dusk: PieceKind[] };
  /** Dawn's material minus Dusk's: positive when Dawn is ahead. */
  lead: number;
};

export function material(board: readonly string[]): Material {
  const count = (letter: string) => board.filter((piece) => piece === letter).length;
  const missing = (upper: boolean) => ORDER.flatMap((kind) => {
    // A promoted pawn can leave more of a piece than the set began with; nothing is missing then.
    const left = count(upper ? kind.toUpperCase() : kind);
    return Array.from({ length: Math.max(0, START[kind] - left) }, () => kind as PieceKind);
  });
  const worth = (upper: boolean) => board.reduce((sum, piece) => {
    if (piece === "." || (piece === piece.toUpperCase()) !== upper) return sum;
    return sum + VALUE[piece.toLowerCase() as PieceKind];
  }, 0);
  return { taken: { dawn: missing(false), dusk: missing(true) }, lead: worth(true) - worth(false) };
}
