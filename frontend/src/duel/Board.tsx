// The hall's board. It draws a position the chain reported, never one the page made up,
// except that a move the page has signed shows as pending until a read confirms it.

import { forwardRef, useRef, useState, type KeyboardEvent } from "react";
import { ARMY, PIECE_NAMES, PieceFigure, armyOf, type PieceKind } from "./pieces";
import { squareName, type Pos } from "./rules";

export type Bubble = { key: string; text: string; cell: number; army: "dawn" | "dusk" };

type Props = {
  pos: Pos;
  /** Player B sees Dusk at the bottom. Everyone else sees Dawn at the bottom. */
  flipped: boolean;
  selected: number | null;
  targets: number[];
  last: { from: number; to: number } | null;
  check: number | null;
  pending: { from: number; to: number } | null;
  /** Whether the viewer may pick squares now. */
  live: boolean;
  bubbles: Bubble[];
  onSquare: (square: number) => void;
};

/** The chain square drawn in a cell (0 is top-left). */
export function squareAt(cell: number, flipped: boolean): number {
  const row = Math.floor(cell / 8);
  const col = cell % 8;
  return flipped ? row * 8 + (7 - col) : (7 - row) * 8 + col;
}

/** The cell that draws a chain square. */
export function cellOf(square: number, flipped: boolean): number {
  const rank = Math.floor(square / 8);
  const file = square % 8;
  return flipped ? rank * 8 + (7 - file) : (7 - rank) * 8 + file;
}

function describe(piece: string, square: number): string {
  if (piece === ".") return `${squareName(square)}, empty`;
  const army = ARMY[armyOf(piece)].name;
  return `${squareName(square)}, ${army} ${PIECE_NAMES[piece.toLowerCase() as PieceKind]}`;
}

export const Board = forwardRef<HTMLDivElement, Props>(function Board({ pos, flipped, selected, targets, last, check, pending, live, bubbles, onSquare }, ref) {
  const [focus, setFocus] = useState(() => cellOf(selected ?? 12, flipped));
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  function onKey(event: KeyboardEvent<HTMLButtonElement>, cell: number) {
    const row = Math.floor(cell / 8);
    const col = cell % 8;
    const next = { ArrowUp: row > 0 ? cell - 8 : cell, ArrowDown: row < 7 ? cell + 8 : cell, ArrowLeft: col > 0 ? cell - 1 : cell, ArrowRight: col < 7 ? cell + 1 : cell }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setFocus(next);
    buttons.current[next]?.focus();
  }

  const cells = Array.from({ length: 64 }, (_, cell) => cell);
  return (
    <div className="duel-board-wrap">
      <div className="duel-board" ref={ref} role="group" aria-label="The board">
        {cells.map((cell) => {
          const square = squareAt(cell, flipped);
          const piece = pos.board[square]!;
          const dark = (Math.floor(cell / 8) + cell) % 2 === 1;
          const classes = ["duel-square", dark ? "is-dark" : "is-light"];
          if (selected === square) classes.push("is-selected");
          if (targets.includes(square)) classes.push(piece === "." ? "is-target" : "is-target is-take");
          if (last && (last.from === square || last.to === square)) classes.push("is-last");
          if (check === square) classes.push("is-check");
          if (pending?.to === square) classes.push("is-pending");
          return (
            <button
              key={cell}
              ref={(el) => { buttons.current[cell] = el; }}
              type="button"
              className={classes.join(" ")}
              tabIndex={cell === focus ? 0 : -1}
              aria-label={describe(piece, square)}
              aria-pressed={selected === square}
              aria-disabled={!live}
              onFocus={() => setFocus(cell)}
              onKeyDown={(event) => onKey(event, cell)}
              onClick={() => { if (live) onSquare(square); }}
            >
              {(cell % 8 === 0) && <span className="duel-rank" aria-hidden="true">{squareName(square)[1]}</span>}
              {(cell >= 56) && <span className="duel-file" aria-hidden="true">{squareName(square)[0]}</span>}
            </button>
          );
        })}
        {cells.map((cell) => {
          const square = squareAt(cell, flipped);
          const piece = pos.board[square]!;
          if (piece === ".") return null;
          const army = armyOf(piece);
          const lifted = pending?.from === square;
          return (
            <div
              key={`${square}-${piece}`}
              className={`duel-slot${lifted ? " is-lifted" : ""}`}
              data-cell={cell}
              data-army={army}
              style={{ ["--c" as string]: cell % 8, ["--r" as string]: Math.floor(cell / 8) }}
              aria-hidden="true"
            >
              <div className="duel-upright">
                <div className="duel-stand">
                  <PieceFigure kind={piece.toLowerCase() as PieceKind} army={army} size={100} className={army === "dusk" ? "is-facing" : ""} />
                </div>
              </div>
            </div>
          );
        })}
        {bubbles.map((bubble) => (
          <div key={bubble.key} className={`duel-say ${bubble.army}`} style={{ ["--c" as string]: bubble.cell % 8, ["--r" as string]: Math.floor(bubble.cell / 8) }} aria-hidden="true">
            <span>{bubble.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
});
