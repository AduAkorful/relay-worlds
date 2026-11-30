// How a hillside looks. The chain sends a lattice: which mounds exist, which are neighbours,
// where the stream crosses each column, and a nudge per mound. The chain stores no positions,
// so the drawing is ours: the lattice laid out in depth (far rows small and close together,
// near rows large), every mound nudged, the footpaths curved, the stream meandering, and
// scenery placed from the run number. In portrait the hill turns so the stream runs toward you.
// Ported from the playtest; nothing here changes what a planting does.
import type { Hillside } from "../chain/orchard";

export type View = { w: number; h: number; sky: number };
export type Spot = { col: number; row: number; x: number; y: number; s: number; wet: boolean };
export type Hole = { x: number; y: number; s: number; kind: number };
export type FootPath = { i: number; j: number; d: string; s: number; cross: { x: number; y: number; ang: number } | null };
export type Decor = { x: number; y: number; s: number; kind: "tuft" | "flower" | "bush"; hue: number };

export type Layout = {
  view: View;
  portrait: boolean;
  mounds: Spot[];
  holes: Hole[];
  river: { pts: [number, number][]; sc: number[] };
  paths: FootPath[];
  decor: Decor[];
  horizon: { trees: { x: number; r: number }[]; house: number };
  patches: [number, number, number, number][];
  hills: number[];
};

const LANDSCAPE: View = { w: 1000, h: 680, sky: 100 };
const PORTRAIT: View = { w: 680, h: 1120, sky: 130 };

/** The playtest's seeded generator, so a run's scenery is the same on every screen. */
export function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One seeded number from two integers. */
export const rnd = (a: number, b = 0) => mulberry32((a * 2654435761 + b * 40503) >>> 0)();

/** A Catmull-Rom curve through the points, seg steps per span. */
export function catmull(p: [number, number][], seg: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)]!, b = p[i]!, c = p[i + 1]!, d = p[Math.min(p.length - 1, i + 2)]!;
    for (let t = 0; t < seg; t++) {
      const s = t / seg, s2 = s * s, s3 = s2 * s;
      const at = (k: 0 | 1) => 0.5 * (2 * b[k] + (-a[k] + c[k]) * s + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * s2 + (-a[k] + 3 * b[k] - 3 * c[k] + d[k]) * s3);
      out.push([at(0), at(1)]);
    }
  }
  out.push(p[p.length - 1]!);
  return out;
}

/** The whole drawing for one hillside, run and orientation. The same inputs always give the same picture. */
export function layoutHillside(h: Hillside, run: number, tier: string, portrait: boolean): Layout {
  const view = portrait ? PORTRAIT : LANDSCAPE;
  const depth = portrait ? h.cols : h.rows;
  const across = portrait ? h.rows : h.cols;
  const top = view.sky + (portrait ? 100 : 74);
  const bottom = view.h - (portrait ? 100 : 66);
  const mid = view.w / 2;
  const fw = view.w * (portrait ? 0.8 : 0.86);
  const ease = (t: number) => 0.6 * t + 0.4 * t * t;
  const at = (lat: number, dep: number) => {
    const t = (dep + 0.5) / depth;
    const w = fw * (0.66 + 0.34 * t);
    return { x: mid + ((lat + 0.5) / across - 0.5) * w, y: top + (bottom - top) * ease(t), s: 0.74 + 0.56 * t, cw: w / across, ch: (bottom - top) / depth };
  };
  const pos = (c: number, r: number) => (portrait ? at(r, c) : at(c, r));

  const mounds: Spot[] = h.mounds.map((m) => {
    const col = m.slot % h.cols, row = Math.floor(m.slot / h.cols), g = pos(col, row), n = m.nudge;
    return {
      col, row, wet: m.wet,
      x: g.x + (((n % 8) - 3.5) / 3.5) * 0.2 * g.cw,
      y: g.y + (((n >> 3) - 3.5) / 3.5) * 0.09 * g.ch,
      s: g.s * (0.92 + ((n * 37) % 17) / 100),
    };
  });
  const taken = new Set(h.mounds.map((m) => m.slot));
  const holes: Hole[] = [];
  for (let slot = 0; slot < h.cols * h.rows; slot++) {
    if (taken.has(slot)) continue;
    const c = slot % h.cols, r = Math.floor(slot / h.cols), g = pos(c, r);
    holes.push({ x: g.x + (rnd(c, r) - 0.5) * 0.3 * g.cw, y: g.y, s: g.s, kind: (slot * 7 + run) % 3 });
  }

  // The stream: between rows stream[c]-1 and stream[c] of each column, then a gentle meander.
  let ctrl = h.stream.map((row, c) => {
    const a = pos(c, row - 1), b = pos(c, row);
    return [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.s + b.s) / 2] as [number, number, number];
  });
  const c0 = ctrl[0]!, cN = ctrl[ctrl.length - 1]!;
  const first: [number, number, number] = portrait ? [c0[0], view.sky + 6, 0.45] : [-90, c0[1], c0[2]];
  const last: [number, number, number] = portrait ? [cN[0], view.h + 70, cN[2]] : [view.w + 90, cN[1], cN[2]];
  ctrl = [first, ...ctrl, last];
  const pts = catmull(ctrl.map((p) => [p[0], p[1]]), 14);
  const sc = catmull(ctrl.map((p) => [p[2], 0]), 14).map((q) => q[0]);
  const meander = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!;
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, o = Math.sin(i * 0.33 + run) * 6 * sc[i]!;
    return [p[0] - (dy / l) * o, p[1] + (dx / l) * o] as [number, number];
  });
  const river = { pts: meander, sc };

  // Footpaths: worn trails with a slight bend, and stepping stones where one crosses the stream.
  const paths: FootPath[] = [];
  h.mounds.forEach((m, i) => m.paths.forEach((j) => {
    if (i > j) return;
    const a = mounds[i]!, b = mounds[j]!;
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy), bend = (rnd(i, j) - 0.5) * 0.28 * l;
    const cx = (a.x + b.x) / 2 - (dy / l) * bend, cy = (a.y + b.y) / 2 + (dx / l) * bend;
    const cross = a.col === b.col && Math.min(a.row, b.row) === h.stream[a.col]! - 1 && Math.max(a.row, b.row) === h.stream[a.col];
    paths.push({
      i, j, s: (a.s + b.s) / 2,
      d: `M${a.x.toFixed(1)} ${a.y.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`,
      cross: cross ? { x: 0.25 * a.x + 0.5 * cx + 0.25 * b.x, y: 0.25 * a.y + 0.5 * cy + 0.25 * b.y, ang: (Math.atan2(dy, dx) * 180) / Math.PI } : null,
    });
  }));

  // Scenery: tufts and flowers off the mounds and the water, bushes at the field's edges.
  const nearWater = (x: number, y: number, d: number) => river.pts.some((p) => Math.hypot(p[0] - x, p[1] - y) < d);
  const clear = (x: number, y: number, d: number) =>
    !mounds.some((m) => Math.hypot(m.x - x, (m.y - y) * 1.4) < d * m.s) && !holes.some((o) => Math.hypot(o.x - x, o.y - y) < d * o.s);
  const decor: Decor[] = [];
  const r = mulberry32(run * 977 + tier.length);
  for (let k = 0; k < 260 && decor.length < 70; k++) {
    const x = r() * view.w, y = view.sky + 40 + r() * (view.h - view.sky - 40), t = (y - top) / (bottom - top), s = 0.5 + 0.55 * Math.max(0, Math.min(1, t));
    if (!clear(x, y, 58) || nearWater(x, y, 30 * s)) continue;
    const kind = r() < 0.55 ? "tuft" : r() < 0.75 ? "flower" : "bush";
    if (kind === "bush" && !(x < view.w * 0.12 || x > view.w * 0.88 || y > view.h - 70)) continue;
    decor.push({ x, y, s, kind, hue: Math.floor(r() * 3) });
  }
  decor.sort((a, b) => a.y - b.y);
  const count = portrait ? 14 : 22;
  const horizon = { trees: Array.from({ length: count }, (_, k) => ({ x: (k + r() * 0.6) * (view.w / (count - 1)), r: 9 + r() * 9 })), house: 0.15 + r() * 0.7 };
  const patches: [number, number, number, number][] = [];
  for (let k = 0; k < 6; k++) patches.push([r() * view.w, view.sky + 70 + r() * (view.h - view.sky - 70), 90 + r() * 150, 26 + r() * 40]);
  return { view, portrait, mounds, holes, river, paths, decor, horizon, patches, hills: [r(), r(), r(), r()] };
}

/** The stream as a filled band, half wide at full scale. */
export function riverPoly(layout: Layout, half: number): string {
  const p = layout.river.pts, sc = layout.river.sc, L: [number, number][] = [], R: [number, number][] = [];
  p.forEach((q, i) => {
    const a = p[Math.max(0, i - 1)]!, b = p[Math.min(p.length - 1, i + 1)]!;
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, w = half * sc[i]!;
    L.push([q[0] - (dy / l) * w, q[1] + (dx / l) * w]);
    R.push([q[0] + (dy / l) * w, q[1] - (dx / l) * w]);
  });
  return "M" + L.concat(R.reverse()).map((q) => q[0].toFixed(1) + " " + q[1].toFixed(1)).join(" L") + "Z";
}
