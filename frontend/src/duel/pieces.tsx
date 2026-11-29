// The Duel's pieces, from the approved playtest. The art is original. Player A leads the Dawn army
// (white) and Player B the Dusk army (black). Each figure is drawn in a 100 × 140 box, standing on
// y = 132, with its weapon in a `.wpn` group so a fight can swing it.

import { useId } from "react";

export type PieceKind = "p" | "n" | "b" | "r" | "q" | "k";
export type Army = "dawn" | "dusk";

export const ARMY = {
  dawn: { seat: "Player A", name: "Dawn", colour: "white" },
  dusk: { seat: "Player B", name: "Dusk", colour: "black" },
} as const;

export const PIECE_NAMES: Record<PieceKind, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };

// Fixed strings written here, never data from the chain.
const SHAPES: Record<PieceKind, string> = {
  p: `<path class="body" d="M28 130 C28 118 34 112 40 110 L38 96 C30 92 28 84 30 76 L70 76 C72 84 70 92 62 96 L60 110 C66 112 72 118 72 130 Z"/>
      <path class="body" d="M36 76 C34 58 42 48 50 48 C58 48 66 58 64 76 Z"/>
      <path class="detail" d="M40 64 L60 64"/>
      <path class="body" d="M24 82 C18 92 20 104 30 108 L36 84 Z"/>
      <g class="wpn" style="transform-origin:76px 96px"><path class="detail" d="M80 132 L80 34"/><path class="body" d="M74 46 L80 24 L86 46 Z"/></g>`,
  n: `<path class="body" d="M24 130 C24 116 32 110 38 108 C34 96 32 86 36 76 C30 70 26 62 30 54 C34 46 44 40 48 30 L52 40 C64 40 76 52 78 66 C80 76 74 80 68 78 L56 72 C58 86 66 98 66 108 C72 110 76 116 76 130 Z"/>
      <circle class="eye" cx="52" cy="54" r="3"/>
      <path class="detail" d="M44 40 C40 50 40 60 44 68 M62 108 L38 108"/>`,
  b: `<path class="body" d="M28 130 C28 118 36 112 40 110 C36 96 34 82 38 70 C40 56 44 40 50 24 C56 40 60 56 62 70 C66 82 64 96 60 110 C64 112 72 118 72 130 Z"/>
      <path class="detail" d="M46 46 L56 60 M40 110 L60 110"/>
      <g class="wpn" style="transform-origin:34px 96px"><path class="detail" d="M34 96 L28 90"/><path class="body" d="M28 92 L14 40 L22 38 L32 88 Z"/><path class="detail" d="M22 92 L36 86"/></g>`,
  r: `<path class="body" d="M22 130 L26 112 L30 112 L30 56 L22 56 L22 34 L32 34 L32 42 L42 42 L42 34 L58 34 L58 42 L68 42 L68 34 L78 34 L78 56 L70 56 L70 112 L74 112 L78 130 Z"/>
      <path class="detail" d="M36 70 L64 70 M36 92 L64 92 M50 70 L50 92"/>
      <rect class="eye" x="42" y="58" width="16" height="4" rx="2"/>
      <g class="wpn" style="transform-origin:74px 64px"><path class="body" d="M70 60 L90 66 L92 86 L74 82 Z"/></g>`,
  q: `<path class="body" d="M24 130 C24 116 32 110 38 108 C30 92 32 76 40 64 L34 34 L44 50 L50 26 L56 50 L66 34 L60 64 C68 76 70 92 62 108 C68 110 76 116 76 130 Z"/>
      <circle class="eye" cx="50" cy="60" r="3"/>
      <path class="detail" d="M38 108 L62 108 M42 84 C46 90 54 90 58 84"/>
      <g class="wpn" style="transform-origin:66px 96px"><path class="detail" d="M66 96 L72 90"/><path class="body" d="M70 92 L90 42 L94 44 L76 94 Z"/></g>`,
  k: `<path class="body" d="M22 130 C22 114 30 108 36 106 C28 92 28 74 36 62 L32 40 L42 48 L50 30 L58 48 L68 40 L64 62 C72 74 72 92 64 106 C70 108 78 114 78 130 Z"/>
      <path class="body" d="M46 30 L50 16 L54 30 Z"/>
      <path class="detail" d="M36 106 L64 106 M36 62 L64 62"/>
      <circle class="eye" cx="50" cy="80" r="4"/>
      <g class="wpn" style="transform-origin:70px 100px"><path class="detail" d="M70 100 L82 62"/><circle class="body" cx="84" cy="56" r="8"/><path class="detail" d="M84 44 L84 48 M94 56 L92 56 M74 56 L76 56"/></g>`,
};

const STOPS: Record<Army, [string, string, string]> = {
  dawn: ["#f6f1e6", "#d8d0c1", "#a59c8b"],
  dusk: ["#626a76", "#363b44", "#16181d"],
};

/** One figure. `label` names it for a screen reader; without one it is decoration. */
export function PieceFigure({ kind, army, size = 64, label, className = "" }: { kind: PieceKind; army: Army; size?: number; label?: string; className?: string }) {
  const id = `duel-${useId().replace(/:/g, "")}`;
  const [a, b, c] = STOPS[army];
  return (
    <svg
      className={`duel-piece ${army} ${className}`.trim()}
      viewBox="0 0 100 140"
      width={size}
      height={(size * 140) / 100}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ ["--piece-fill" as string]: `url(#${id})` }}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset={army === "dawn" ? ".55" : ".5"} stopColor={b} />
          <stop offset="1" stopColor={c} />
        </linearGradient>
      </defs>
      <g dangerouslySetInnerHTML={{ __html: SHAPES[kind] }} />
    </svg>
  );
}

/** The army of a FEN letter: upper case is Dawn. */
export function armyOf(letter: string): Army {
  return letter === letter.toUpperCase() ? "dawn" : "dusk";
}
