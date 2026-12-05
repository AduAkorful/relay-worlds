// The hall's board. It draws a position the chain reported, never one the page made up,
// except that a move the page has signed shows as a ghost on its square until a read confirms it.
// Pieces move by drag and drop, by clicking a piece then a square, or with the keyboard.

import { forwardRef, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { ARMY, PIECE_NAMES, armyOf, type PieceKind } from "./pieces";
import { ChessPiece } from "./staunton";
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
  /** Whether a piece on this square belongs to the viewer, so it can be dragged. */
  canDrag: (square: number) => boolean;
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

/** How far a press must travel before it counts as a drag rather than a click. */
const DRAG_START_PX = 5;

type Drag = { from: number; cell: number; x: number; y: number; id: number; moved: boolean; el: HTMLElement | null };

export const Board = forwardRef<HTMLDivElement, Props>(function Board({ pos, flipped, selected, targets, last, check, pending, live, canDrag, bubbles, onSquare }, ref) {
  const [focus, setFocus] = useState(() => cellOf(selected ?? 12, flipped));
  const [hover, setHover] = useState<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const drag = useRef<Drag | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);

  function setRefs(el: HTMLDivElement | null) {
    boardRef.current = el;
    if (typeof ref === "function") ref(el);
    else if (ref) ref.current = el;
  }

  function cellAt(clientX: number, clientY: number): number | null {
    const box = boardRef.current?.getBoundingClientRect();
    if (!box) return null;
    const col = Math.floor(((clientX - box.left) / box.width) * 8);
    const row = Math.floor(((clientY - box.top) / box.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    return row * 8 + col;
  }

  function onKey(event: KeyboardEvent<HTMLButtonElement>, cell: number) {
    const row = Math.floor(cell / 8);
    const col = cell % 8;
    const next = { ArrowUp: row > 0 ? cell - 8 : cell, ArrowDown: row < 7 ? cell + 8 : cell, ArrowLeft: col > 0 ? cell - 1 : cell, ArrowRight: col < 7 ? cell + 1 : cell }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    setFocus(next);
    buttons.current[next]?.focus();
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!live || event.button !== 0) return;
    const cell = cellAt(event.clientX, event.clientY);
    if (cell === null) return;
    const square = squareAt(cell, flipped);
    onSquare(square);
    if (!canDrag(square)) return;
    const el = boardRef.current?.querySelector<HTMLElement>(`.duel-slot[data-cell="${cell}"]`) ?? null;
    drag.current = { from: square, cell, x: event.clientX, y: event.clientY, id: event.pointerId, moved: false, el };
    try { boardRef.current?.setPointerCapture(event.pointerId); } catch { /* the drag still follows the board */ }
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    if (!current.moved && Math.hypot(dx, dy) < DRAG_START_PX) return;
    if (!current.moved) { current.moved = true; setDragging(current.cell); }
    if (current.el) current.el.style.transform = `translate(${dx}px, ${dy}px)`;
    setHover(cellAt(event.clientX, event.clientY));
  }

  function endDrag(event: ReactPointerEvent<HTMLDivElement>, drop: boolean) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    drag.current = null;
    if (current.el) current.el.style.transform = "";
    setDragging(null);
    setHover(null);
    if (!drop || !current.moved) return;
    const cell = cellAt(event.clientX, event.clientY);
    if (cell === null || cell === current.cell) return;
    onSquare(squareAt(cell, flipped));
  }

  const cells = Array.from({ length: 64 }, (_, cell) => cell);
  const ghost = pending ? pos.board[pending.from] ?? "." : ".";
  return (
    <div className="duel-board-wrap">
      <div
        className={`duel-board${dragging !== null ? " is-dragging" : ""}${live ? " is-live" : ""}`}
        ref={setRefs}
        role="group"
        aria-label="The board"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(event) => endDrag(event, true)}
        onPointerCancel={(event) => endDrag(event, false)}
      >
        {cells.map((cell) => {
          const square = squareAt(cell, flipped);
          const piece = pos.board[square]!;
          const dark = (Math.floor(cell / 8) + cell) % 2 === 1;
          const classes = ["duel-square", dark ? "is-dark" : "is-light"];
          if (selected === square) classes.push("is-selected");
          if (targets.includes(square)) classes.push(piece === "." ? "is-target" : "is-target is-take");
          if (last && (last.from === square || last.to === square)) classes.push("is-last");
          if (check === square) classes.push("is-check");
          if (pending?.to === square || pending?.from === square) classes.push("is-pending");
          if (hover === cell && dragging !== null) classes.push("is-hover");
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
              // Pointer presses are handled by the board; a click with no pointer is the keyboard's Enter or Space.
              onClick={(event) => { if (event.detail === 0 && live) onSquare(square); }}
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
          const classes = ["duel-slot"];
          if (pending?.from === square) classes.push("is-leaving");
          if (dragging === cell) classes.push("is-dragged");
          return (
            <div
              key={`${square}-${piece}`}
              className={classes.join(" ")}
              data-cell={cell}
              data-army={army}
              style={{ ["--c" as string]: cell % 8, ["--r" as string]: Math.floor(cell / 8) }}
              aria-hidden="true"
            >
              <div className="duel-lift">
                <ChessPiece kind={piece.toLowerCase() as PieceKind} army={army} />
              </div>
            </div>
          );
        })}
        {pending && ghost !== "." && (() => {
          const cell = cellOf(pending.to, flipped);
          return (
            <div className="duel-slot is-ghost" style={{ ["--c" as string]: cell % 8, ["--r" as string]: Math.floor(cell / 8) }} aria-hidden="true">
              <div className="duel-lift"><ChessPiece kind={ghost.toLowerCase() as PieceKind} army={armyOf(ghost)} /></div>
            </div>
          );
        })()}
        {bubbles.map((bubble) => (
          <div key={bubble.key} className={`duel-say ${bubble.army}${bubble.cell < 8 ? " is-below" : ""}${bubble.cell % 8 < 2 ? " is-left" : bubble.cell % 8 > 5 ? " is-right" : ""}`} style={{ ["--c" as string]: bubble.cell % 8, ["--r" as string]: Math.floor(bubble.cell / 8) }} aria-hidden="true">
            <span>{bubble.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
});
