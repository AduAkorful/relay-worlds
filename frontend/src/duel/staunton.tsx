// The Duel's board pieces: a Staunton set drawn for Relay Worlds, in a 100 × 100 box standing on y = 92.
// Dawn (Player A) is white and Dusk (Player B) is black. The shapes are fixed strings, never chain data.
// The fill gradients live in <PieceDefs />, drawn once per page that shows these pieces.

import type { PieceKind } from "./pieces";

/** b: a filled, outlined body. d: a line drawn on the body. e: a dot in the line colour. */
type Part = ["b" | "d" | "e", string];

const BASE: Part[] = [
  ["b", "M18 92 Q18 84 26 83 L74 83 Q82 84 82 92 Z"],
  ["b", "M27 83 Q27 77 33 76 L67 76 Q73 77 73 83 Z"],
];
const SHAPES: Record<PieceKind, Part[]> = {
  p: [
    ["b", "M23 92 Q23 85 30 84 L70 84 Q77 85 77 92 Z"],
    ["b", "M31 84 Q31 78 36 77 L64 77 Q69 78 69 84 Z"],
    ["b", "M38 77 Q43.5 68 42.5 60 L57.5 60 Q56.5 68 62 77 Z"],
    ["b", "M34 58 Q34 54 40 53.5 L60 53.5 Q66 54 66 58 Q66 61.5 60 61.5 L40 61.5 Q34 61.5 34 58 Z"],
    ["b", "M50 27 A13.5 13.5 0 1 1 49.99 27 Z"],
  ],
  r: [...BASE,
    ["b", "M32 76 L35.5 46 L64.5 46 L68 76 Z"],
    ["b", "M29 47 L29 42 L71 42 L71 47 Z"],
    ["b", "M30 42 L30 21 L39 21 L39 27 L45.5 27 L45.5 21 L54.5 21 L54.5 27 L61 27 L61 21 L70 21 L70 42 Z"],
    ["d", "M33 35 L67 35"],
  ],
  b: [...BASE,
    ["b", "M37 76 Q44 69 43.5 63 L56.5 63 Q56 69 63 76 Z"],
    ["b", "M34 62 Q34 58 40 57.5 L60 57.5 Q66 58 66 62 Q66 65.5 60 65.5 L40 65.5 Q34 65.5 34 62 Z"],
    ["b", "M50 24 C38 33 33 44 37.5 52 Q41 57.5 50 57.5 Q59 57.5 62.5 52 C67 44 62 33 50 24 Z"],
    ["d", "M56.5 35 L46 47"],
    ["b", "M50 14.5 A5 5 0 1 1 49.99 14.5 Z"],
  ],
  n: [...BASE,
    ["b", "M30 76 C29 66 34 58 41 51 C36 51 31 53 26 57 C22 60 17 57 18 51 C19 45 28 37 34 31 C37 25 41 21 45 19 L45 11 L52 16.5 C63 17 73 27 75 41 C77 55 71 66 71 76 Z"],
    ["d", "M57 22 C66 31 68 45 66 62"],
    ["d", "M41 51 C39 47 35 45 31 47"],
    ["e", "M40 32 A2.6 2.6 0 1 1 39.99 32 Z"],
    ["e", "M24 52 A1.8 1.8 0 1 1 23.99 52 Z"],
  ],
  q: [...BASE,
    ["b", "M34 76 C40 66 40 57 36.5 49 L63.5 49 C60 57 60 66 66 76 Z"],
    ["b", "M34 50 L23 26 L37 39 L38 18 L46 36 L50 13 L54 36 L62 18 L63 39 L77 26 L66 50 Z"],
    ["b", "M33 51 Q33 47.5 39 47 L61 47 Q67 47.5 67 51 Q67 54.5 61 54.5 L39 54.5 Q33 54.5 33 51 Z"],
    ["b", "M23 21.5 A4 4 0 1 1 22.99 21.5 Z"],
    ["b", "M38 13.5 A4 4 0 1 1 37.99 13.5 Z"],
    ["b", "M50 8.5 A4 4 0 1 1 49.99 8.5 Z"],
    ["b", "M62 13.5 A4 4 0 1 1 61.99 13.5 Z"],
    ["b", "M77 21.5 A4 4 0 1 1 76.99 21.5 Z"],
  ],
  k: [...BASE,
    ["b", "M34 76 C40 66 40 57 36.5 49 L63.5 49 C60 57 60 66 66 76 Z"],
    ["b", "M35 49 C28 41 31 30 40 29.5 Q46 29.5 50 34 Q54 29.5 60 29.5 C69 30 72 41 65 49 Z"],
    ["b", "M33 51 Q33 47.5 39 47 L61 47 Q67 47.5 67 51 Q67 54.5 61 54.5 L39 54.5 Q33 54.5 33 51 Z"],
    ["b", "M47 31 L47 23 L42 23 L42 17.5 L47 17.5 L47 11 L53 11 L53 17.5 L58 17.5 L58 23 L53 23 L53 31 Z"],
    ["d", "M50 36 L50 47"],
  ],
};

export function PieceDefs() {
  return (
    <svg className="duel-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="duel-fill-dawn" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fffdf8" />
          <stop offset="1" stopColor="#ddd3c1" />
        </linearGradient>
        <linearGradient id="duel-fill-dusk" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4a443d" />
          <stop offset="1" stopColor="#1a1815" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/** One Staunton piece. `label` names it for a screen reader; without one it is decoration. */
export function ChessPiece({ kind, army, label, className = "" }: { kind: PieceKind; army: "dawn" | "dusk"; label?: string; className?: string }) {
  return (
    <svg
      className={`chess-piece ${army} ${className}`.trim()}
      viewBox="0 0 100 100"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {SHAPES[kind].map(([type, d], index) => (
        <path key={index} className={type === "b" ? "cp-body" : type === "d" ? "cp-line" : "cp-dot"} d={d} />
      ))}
    </svg>
  );
}
