// The playtest's field-guide trees: a tapered trunk with branches, a canopy of overlapping
// leaf clusters lit from the upper left, and a ground shadow. Fruit is drawn from what the
// mound grows, so the harvest can be read off the tree. Colours are the `--tree-*`
// properties in orchard.css, which keep the same greens by day and by night.
import type { Tree } from "../chain/orchard";

const SHADE = "rgba(20,30,10,.28)";
const LIGHT = "rgba(255,255,230,.22)";
const FRUIT: [number, number][] = [[-12, -60], [11, -64], [-1, -47], [16, -48], [-18, -46], [4, -72], [-11, -73], [21, -60], [-23, -58], [8, -55], [-7, -37], [14, -36]];
const CONES: [number, number][] = [[-9, -26], [10, -30], [-5, -44], [7, -50], [-11, -56], [1, -64]];

/** Leaf colours for spring, summer, autumn and winter. Eight seasons are two years: 1 and 5 are spring, and so on. */
export const LEAF = ["#5ea64a", "#3f8a3a", "#c27a2c", "#7f9a87"];

/** The time of year for a 1-based season of eight: 0 spring, 1 summer, 2 autumn, 3 winter. */
export function yearPart(season: number): number {
  return (Math.min(8, Math.max(1, season)) - 1) % 4;
}

/** The leaf colour for a 1-based season of eight. */
export function leafFor(season: number): string {
  return LEAF[yearPart(season)]!;
}

type Circle = [number, number, number];
const clusters = (list: Circle[], fill: string) => list.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`).join("");

/** Fruit marks: one apple, cherry or cone per unit grown, up to the spots the canopy has. `lost` marks the ones a change would take away. */
function fruit(kind: Tree, grown: number, lost = 0): string {
  if (kind === "hive") return "";
  const spots = kind === "pine" ? CONES : FRUIT;
  const keep = Math.min(Math.max(0, grown), spots.length);
  const shown = Math.min(keep + Math.max(0, lost), spots.length);
  let out = "";
  for (let f = 0; f < shown; f++) {
    const cls = f < keep ? "orchard-fruit" : "orchard-fruit is-lost";
    const [x, y] = spots[f]!;
    if (kind === "apple") out += `<circle class="${cls}" cx="${x}" cy="${y}" r="4.6" fill="var(--tree-apple)"/>`;
    else if (kind === "cherry") out += `<g class="${cls}"><path d="M${x} ${y - 7} q3 -4 6 -5" stroke="#5b3a1e" stroke-width="1.2" fill="none"/><circle cx="${x}" cy="${y}" r="3.6" fill="var(--tree-cherry)"/></g>`;
    else out += `<ellipse class="${cls}" cx="${x}" cy="${y}" rx="3.4" ry="5" fill="var(--tree-cone)"/>`;
  }
  return out;
}

export type TreeOptions = { grown?: number; lost?: number; frosted?: boolean; leaf?: string };

/** One tree as SVG markup, rooted at (0, 0) and about 100 units tall. Every value in it is a number or a constant. */
export function treeMarkup(kind: Tree, { grown = 0, lost = 0, frosted = false, leaf = LEAF[1]! }: TreeOptions = {}): string {
  let body = `<ellipse cx="2" cy="2" rx="${kind === "hive" ? 24 : 30}" ry="7" fill="#000" opacity=".16"/>`;
  if (kind === "apple") {
    body += `<path d="M-6 2 C-5 -12 -4 -22 -3 -30 L3 -30 C4 -22 5 -12 7 2 Z" fill="var(--tree-trunk)"/>`
      + `<path d="M-2 -26 C-8 -34 -14 -38 -20 -44 M1 -26 C7 -33 13 -38 19 -42 M0 -30 C0 -40 1 -48 1 -56" stroke="var(--tree-trunk)" stroke-width="3.2" fill="none" stroke-linecap="round"/>`
      + `<path d="M2 -2 C3 -12 3 -20 2 -28" stroke="#5a3d24" stroke-width="1.4" fill="none" opacity=".6"/>`;
    const base: Circle[] = [[-20, -48, 15], [18, -47, 15], [0, -44, 17], [-12, -64, 17], [12, -66, 17], [0, -76, 14], [-26, -58, 11], [26, -58, 11]];
    body += `<g class="orchard-leaves">${clusters(base, leaf)}</g>${clusters(base.map(([x, y, r]) => [x + 3, y + 4, r * 0.8]), SHADE)}${clusters([[-14, -70, 9], [-4, -80, 7], [-22, -54, 6], [8, -72, 7]], LIGHT)}`;
  } else if (kind === "cherry") {
    const b1 = frosted ? "#d3dde9" : "var(--tree-blossom)";
    const b2 = frosted ? "#bccadb" : "var(--tree-blossom-2)";
    body += `<path d="M-5 2 C-4 -10 -3 -20 -2 -28 L3 -28 C4 -20 5 -10 6 2 Z" fill="#5e3a2c"/>`
      + `<path d="M-4 -6 h8 M-3 -13 h7 M-3 -20 h6" stroke="#8c6553" stroke-width="1.2"/>`
      + `<path d="M-1 -26 C-9 -32 -16 -36 -22 -42 M1 -26 C9 -31 15 -36 21 -40 M0 -28 C-1 -40 0 -50 0 -60" stroke="#5e3a2c" stroke-width="3" fill="none" stroke-linecap="round"/>`;
    const puffs: Circle[] = [[-20, -46, 12], [20, -45, 12], [0, -42, 13], [-11, -60, 14], [11, -62, 14], [0, -74, 12], [-24, -58, 9], [24, -56, 9]];
    body += `${clusters(puffs, b2)}${clusters(puffs.map(([x, y, r]) => [x - 2, y - 3, r * 0.78]), b1)}${clusters(puffs.map(([x, y, r]) => [x + 4, y + 5, r * 0.55]), "rgba(120,30,60,.16)")}`;
    for (let k = 0; k < 14; k++) {
      const a = k * 2.4;
      const rr = 8 + ((k * 7) % 18);
      body += `<circle cx="${(Math.cos(a) * rr).toFixed(1)}" cy="${(-58 + Math.sin(a) * rr * 0.7).toFixed(1)}" r="1.6" fill="#fff" opacity=".55"/>`;
    }
    if (frosted) body += `<path d="M-14 -72 l4 4 M14 -60 l-4 4 M-2 -82 v6 M-22 -50 h6" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`;
  } else if (kind === "pine") {
    body += `<path d="M-3.5 2 L-2.5 -18 L2.5 -18 L3.5 2 Z" fill="#5a3d24"/>`;
    const tiers: [number, number, number][] = [[-14, 34, 20], [-32, 28, 18], [-50, 22, 16], [-66, 16, 14], [-80, 10, 12]];
    for (const [y, w, h] of tiers) {
      const right = `M0 ${y - h - 6} L${w * 0.35} ${y - h * 0.45} L${w * 0.3} ${y - h * 0.4} L${w * 0.7} ${y - h * 0.1} L${w * 0.62} ${y - h * 0.08} L${w} ${y} Q${w * 0.5} ${y - 3} 0 ${y + 1}`;
      const left = ` Q${-w * 0.5} ${y - 3} ${-w} ${y} L${-w * 0.62} ${y - h * 0.08} L${-w * 0.7} ${y - h * 0.1} L${-w * 0.3} ${y - h * 0.4} L${-w * 0.35} ${y - h * 0.45} Z`;
      body += `<path d="${right}${left}" fill="var(--tree-pine)"/><path d="${right} Z" fill="var(--tree-pine-2)" opacity=".7"/>`
        + `<path d="M${-w * 0.6} ${y - 2} q${w * 0.25} -4 ${w * 0.5} -1" stroke="rgba(255,255,230,.18)" stroke-width="2" fill="none"/>`;
    }
  } else {
    // A painted box hive on a stand, with a roof and a landing board.
    body += `<rect x="-15" y="-6" width="4" height="8" fill="var(--tree-wood)"/><rect x="11" y="-6" width="4" height="8" fill="var(--tree-wood)"/>`
      + `<rect x="-19" y="-9" width="38" height="4" rx="1" fill="#8a6a45"/>`
      + `<rect x="-15" y="-27" width="30" height="18" fill="var(--tree-hive)"/><rect x="-15" y="-41" width="30" height="13" fill="#e9bb4a"/>`
      + `<path d="M-15 -28 H15" stroke="var(--tree-hive-line)" stroke-width="1.5"/><path d="M8 -27 V-9 M8 -41 V-28" stroke="rgba(0,0,0,.12)" stroke-width="7"/>`
      + `<path d="M-19 -41 H19 L15 -48 H-15 Z" fill="#8f6b4a"/><rect x="-17" y="-43" width="34" height="3" fill="#6e5136"/>`
      + `<rect x="-7" y="-12" width="14" height="3" rx="1.5" fill="var(--tree-hive-line)"/><path d="M-10 -9 L10 -9 L13 -5 L-13 -5 Z" fill="#a3825a"/>`;
  }
  return body + fruit(kind, grown, lost);
}

/** A tree inside a larger SVG, at (x, y), scaled by s. */
export function TreeShape({ kind, x = 0, y = 0, s = 1, ...options }: { kind: Tree; x?: number; y?: number; s?: number } & TreeOptions) {
  return <g className={`orchard-tree is-${kind}`} transform={`translate(${x} ${y}) scale(${s})`} dangerouslySetInnerHTML={{ __html: treeMarkup(kind, options) }} />;
}

/** A tree on its own, for cards, pouches and How to play. */
export function TreeFigure({ kind, size = 64, label, className = "", ...options }: { kind: Tree; size?: number; label?: string; className?: string } & TreeOptions) {
  return (
    <svg className={`orchard-figure ${className}`.trim()} width={size} height={size * 1.26} viewBox="-42 -102 84 106" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <g dangerouslySetInnerHTML={{ __html: treeMarkup(kind, options) }} />
    </svg>
  );
}
