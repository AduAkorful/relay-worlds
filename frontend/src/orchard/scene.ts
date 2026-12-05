// The hillside scene as SVG markup, from a chain read and a layout. Every value written into
// the markup is a number or a constant from this file; no chain text (such as a place name)
// goes into it, so nothing needs escaping. Mounds carry data-mound for the page's handlers.
import type { Hillside, Tree, Weather } from "../chain/orchard";
import { riverPoly, rnd, type Layout } from "./layout";
import { treeMarkup, yearPart, LEAF } from "./trees";

const SKY = ["#bfe3ef", "#9fd4f0", "#f0d2a6", "#dbe4ee"];
const GRASS = ["#9dcf74", "#7fbe58", "#bdb466", "#c3d2c6"];
const GRASS2 = ["#86bd5d", "#6aa947", "#a9a053", "#adbfb2"];
export const YEAR = ["Spring", "Summer", "Autumn", "Winter"];
export const TREE_NAME: Record<Tree, string> = { apple: "Apple", cherry: "Cherry", pine: "Pine", hive: "Hive" };
export const WEATHER_NAME: Record<Weather, string> = { fair: "Fair weather", frost: "Frost", flood: "Flood", drought: "Drought" };
const UNIT: Record<Tree, [string, string]> = { apple: ["apple", "apples"], cherry: ["cherry", "cherries"], pine: ["cone", "cones"], hive: ["", ""] };

export type SceneState = {
  hillside: Hillside;
  layout: Layout;
  /** Mounds the viewer can plant on now. Empty for a spectator, the waiting seat or a finished run. */
  plantable: boolean;
  picked: number | null;
  /** The tree the viewer is about to plant on `picked`, drawn as a ghost with the fruit it would grow. */
  trial: { mound: number; tree: Tree; grown: number[] } | null;
  /** A planting sent and not yet read back. */
  pending: { mound: number; tree: Tree } | null;
  /** Mounds whose tree arrived in this read, to grow in. */
  fresh: number[];
  /** An almanac season (0-based) the viewer is pointing at, shown on the ground with this season and the next. */
  focusSeason: number | null;
  reduced: boolean;
};

const f1 = (n: number) => n.toFixed(1);

function listed(items: string[]): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/**
 * The aria label of a mound. A screen reader can't see the drawing, so it names the mound by number and
 * lattice place (row 1 is the back), says what grows there, and lists the mounds its footpaths reach:
 * those are the neighbours the rules count.
 */
export function moundLabel(hillside: Hillside, i: number): string {
  const m = hillside.mounds[i]!;
  const place = `Mound ${i + 1}, row ${Math.floor(m.slot / hillside.cols) + 1}, column ${(m.slot % hillside.cols) + 1}`;
  const where = m.wet ? (m.dried ? ", by a dried stretch" : ", by the stream") : "";
  const growing = m.tree === "" ? "empty"
    : m.tree === "hive" ? "a hive, doubling its neighbours"
      : `${TREE_NAME[m.tree].toLowerCase()}, ${m.grown} ${UNIT[m.tree][m.grown === 1 ? 0 : 1]}${m.frostbit ? ", frostbitten" : ""}`;
  const paths = m.paths.length === 0 ? "No footpaths."
    : `Footpaths to mound${m.paths.length === 1 ? "" : "s"} ${listed([...m.paths].sort((x, y) => x - y).map((j) => String(j + 1)))}.`;
  return `${place}${where}: ${growing}. ${paths}`;
}

function basketBox(L: Layout): { bx: number; by: number } {
  return { bx: L.view.w - (L.portrait ? 150 : 170), by: L.portrait ? 14 : 8 };
}

/** Where the basket's number goes. The overlay writes it, so it can count up without redrawing the scene. */
export function basketAt(L: Layout): { x: number; y: number } {
  const { bx, by } = basketBox(L);
  return { x: bx + 75, y: by + 75 };
}

export function sceneMarkup(st: SceneState): string {
  const { hillside: h, layout: L } = st;
  const v = L.view, M = L.mounds, done = h.seat === "";
  const year = yearPart(h.season);
  const seasonIndex = Math.min(7, Math.floor(h.turn / 2));
  let defs = `<filter id="or-soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="9"/></filter>`
    + `<linearGradient id="or-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${done ? "#f2b978" : SKY[year]}"/><stop offset="1" stop-color="${done ? "#f8dfa6" : "#f3f1e2"}"/></linearGradient>`
    + `<linearGradient id="or-field" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${GRASS2[year]}"/><stop offset=".35" stop-color="${GRASS[year]}"/><stop offset="1" stop-color="${GRASS2[year]}"/></linearGradient>`;
  let s = `<rect width="${v.w}" height="${v.h}" fill="url(#or-sky)"/><circle cx="${v.w * 0.12}" cy="${v.sky * 0.5}" r="24" fill="#fff6d6" opacity=".9"/>`;
  const hy = v.sky, hl = L.hills;
  s += `<path d="M0 ${hy - 4} C ${v.w * 0.18} ${hy - 40 - hl[0]! * 24}, ${v.w * 0.42} ${hy - 6}, ${v.w * 0.6} ${hy - 30 - hl[1]! * 20} S ${v.w * 0.9} ${hy - 18}, ${v.w} ${hy - 34} V ${hy + 40} H0Z" fill="#9db8b0" opacity=".55"/>`;
  s += `<path d="M0 ${hy + 18} C ${v.w * 0.2} ${hy - 14 - hl[2]! * 18}, ${v.w * 0.45} ${hy + 16}, ${v.w * 0.7} ${hy - 2 - hl[3]! * 14} S ${v.w * 0.92} ${hy + 10}, ${v.w} ${hy + 4} V ${v.h} H 0 Z" fill="${GRASS2[year]}"/>`;
  for (const t of L.horizon.trees) {
    const y = hy + 10 + Math.sin(t.x * 0.013) * 6;
    s += `<ellipse cx="${f1(t.x)}" cy="${f1(y - t.r * 0.6)}" rx="${f1(t.r * 0.8)}" ry="${f1(t.r)}" fill="#4f7a4a" opacity=".75"/>`;
  }
  s += `<g transform="translate(${f1(L.horizon.house * v.w)} ${f1(hy + 8)}) scale(.9)" opacity=".9"><rect x="-16" y="-16" width="32" height="18" fill="#efe3c8"/><path d="M-20 -15 L0 -30 L20 -15Z" fill="#a4553e"/><rect x="-4" y="-8" width="7" height="10" fill="#6d4a33"/><rect x="8" y="-26" width="4" height="8" fill="#8a7a6a"/></g>`;
  s += `<path d="M0 ${hy + 44} C ${v.w * 0.25} ${hy + 20}, ${v.w * 0.5} ${hy + 58}, ${v.w * 0.75} ${hy + 32} S ${v.w * 0.95} ${hy + 40}, ${v.w} ${hy + 38} V ${v.h} H 0 Z" fill="url(#or-field)"/>`;
  for (const [x, y, rx, ry] of L.patches) s += `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(rx)}" ry="${f1(ry)}" fill="${GRASS2[year]}" opacity=".35"/>`;

  // Footpaths under the water; the picked mound's paths are lit.
  for (const p of L.paths) {
    const lit = st.picked === p.i || st.picked === p.j;
    s += `<path d="${p.d}" fill="none" stroke="${lit ? "#e8b04a" : "#c9ad7c"}" stroke-width="${f1((lit ? 8 : 10) * p.s)}" stroke-linecap="round" opacity="${lit ? 0.95 : 0.75}"/>`;
    if (!lit) s += `<path d="${p.d}" fill="none" stroke="#e3cfa4" stroke-width="${f1(3.5 * p.s)}" stroke-linecap="round" opacity=".7"/>`;
  }
  s += `<path d="${riverPoly(L, 34)}" fill="#c9b98a" opacity=".75"/><path d="${riverPoly(L, 23)}" fill="#5aa6c8"/>`;
  const rline = "M" + L.river.pts.map((q) => f1(q[0]) + " " + f1(q[1])).join(" L");
  s += `<path class="orchard-ripple" d="${rline}" fill="none" stroke="#9fd2e6" stroke-width="4" stroke-linecap="round" stroke-dasharray="18 34" opacity=".75"/>`;

  const blobs = (hits: number[], rad: number) => hits.map((i) => `<circle cx="${f1(M[i]!.x)}" cy="${f1(M[i]!.y - 14 * M[i]!.s)}" r="${f1(rad * M[i]!.s)}"/>`).join("");
  // Dried stretches stay dry for good.
  const dried = h.mounds.map((m, i) => (m.dried ? i : -1)).filter((i) => i >= 0);
  if (dried.length) {
    defs += `<clipPath id="or-dry">${blobs(dried, 78)}</clipPath>`;
    s += `<g clip-path="url(#or-dry)"><path d="${riverPoly(L, 35)}" fill="#cfa96b"/><path d="${rline}" fill="none" stroke="#9c7442" stroke-width="2.5" stroke-dasharray="7 5 2 9"/></g>`;
  }

  // This season's and next season's weather as patches on the ground, and a season the viewer points at.
  const ahead: [number, "now" | "next" | "focus"][] = [];
  if (!done) {
    ahead.push([seasonIndex, "now"]);
    if (seasonIndex + 1 < 8) ahead.push([seasonIndex + 1, "next"]);
  }
  if (st.focusSeason !== null && !ahead.some(([k]) => k === st.focusSeason)) ahead.push([st.focusSeason, "focus"]);
  let labels = "", over = "";
  const placed: [number, number][] = [];
  for (const [k, when] of ahead) {
    const w = h.almanac[k];
    if (!w || w.weather === "fair") continue;
    const strong = when === "now" || when === "focus" || st.focusSeason === k;
    const hm = w.hits.map((i) => M[i]!);
    const minY = Math.min(...hm.map((m) => m.y - 70 * m.s)), mx = hm.reduce((a, m) => a + m.x, 0) / hm.length;
    if (w.weather === "frost") {
      over += `<g pointer-events="none"><g filter="url(#or-soft)" fill="#f3faff" opacity="${strong ? 0.75 : 0.38}">${blobs(w.hits, 72)}</g>`;
      hm.forEach((m, q) => {
        for (let f = 0; f < 3; f++) {
          const x = m.x + (rnd(q, f) - 0.5) * 80 * m.s, y = m.y - (30 + rnd(f, q) * 60) * m.s;
          over += `<path class="orchard-flake" style="animation-duration:${3 + f}s" transform="translate(${f1(x)} ${f1(y)}) scale(${f1(m.s)})" d="M-6 0h12M-3 -5.2l6 10.4M-3 5.2l6 -10.4" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity="${strong ? 0.95 : 0.55}"/>`;
        }
      });
      over += `</g>`;
    } else {
      const col = w.weather === "flood" ? "#2f7fb0" : "#d8ae66";
      s += `<g pointer-events="none"><g filter="url(#or-soft)" fill="${col}" opacity="${w.weather === "drought" ? (strong ? 0.55 : 0.3) : (strong ? 0.4 : 0.2)}">${blobs(w.hits, w.weather === "flood" ? 70 : 62)}</g>`
        + (w.weather === "flood"
          ? hm.map((m) => `<g transform="translate(${f1(m.x)} ${f1(m.y + 3 * m.s)}) scale(${f1(m.s)})" fill="none" stroke="#cfe9f7" stroke-width="2" opacity="${strong ? 0.85 : 0.45}"><ellipse rx="46" ry="15"/><ellipse rx="58" ry="20" stroke-dasharray="10 8"/></g>`).join("")
          : hm.map((m) => `<path transform="translate(${f1(m.x)} ${f1(m.y + 4 * m.s)}) scale(${f1(m.s)})" d="M-34 -2 l10 3 l6 -5 l9 4 M8 2 l8 -4 l12 3" stroke="#9c7442" stroke-width="1.6" fill="none" opacity="${strong ? 0.8 : 0.45}"/>`).join(""))
        + `</g>`;
    }
    let ly = Math.max(v.sky + 24, Math.min(v.h - 12, minY));
    const lx = Math.max(110, Math.min(v.w - 110, mx));
    while (placed.some(([x, y]) => Math.abs(x - lx) < 230 && Math.abs(y - ly) < 24)) ly += 24;
    placed.push([lx, ly]);
    const when2 = when === "now" ? "end of this season" : when === "next" ? "next season" : `season ${k + 1}`;
    labels += `<text class="orchard-scenetext" x="${f1(lx)}" y="${f1(ly)}" text-anchor="middle" font-size="${strong ? 17 : 14}" font-weight="700" style="stroke-width:4px" opacity="${strong ? 1 : 0.85}">${WEATHER_NAME[w.weather]} · ${when2}</text>`;
  }
  for (const p of L.paths) {
    if (!p.cross) continue;
    const c = p.cross;
    s += `<g transform="translate(${f1(c.x)} ${f1(c.y)}) rotate(${f1(c.ang)}) scale(${f1(p.s)})"><ellipse cx="-13" cy="0" rx="7" ry="5" fill="#a9a395"/><ellipse cx="0" cy="1" rx="8" ry="5.5" fill="#bab4a5"/><ellipse cx="13" cy="-1" rx="7" ry="5" fill="#a9a395"/></g>`;
  }
  s += `<defs>${defs}</defs>`;

  // Everything that stands on the ground, back to front.
  const items: [number, () => string][] = [];
  for (const d of L.decor) {
    items.push([d.y, () => {
      const t = `translate(${f1(d.x)} ${f1(d.y)}) scale(${f1(d.s)})`;
      if (d.kind === "tuft") return `<path transform="${t}" d="M-5 0 q1 -9 -3 -13 M0 0 q0 -11 2 -15 M5 0 q1 -8 5 -11" stroke="#4f8a3c" stroke-width="2" fill="none" stroke-linecap="round" opacity=".8"/>`;
      if (d.kind === "flower") return `<g transform="${t}"><path d="M0 0 v-9" stroke="#4f8a3c" stroke-width="1.5"/><circle cy="-10" r="3.2" fill="${["#fff7e8", "#f4cf4c", "#e9a3c4"][d.hue]}"/></g>`;
      return `<g transform="${t}"><ellipse cx="0" cy="2" rx="26" ry="7" fill="#000" opacity=".1"/><circle cx="-12" cy="-12" r="14" fill="#4c8640"/><circle cx="10" cy="-14" r="16" fill="#558f47"/><circle cx="0" cy="-24" r="14" fill="#5f9b4f"/></g>`;
    }]);
  }
  for (const o of L.holes) {
    items.push([o.y, () => {
      const t = `translate(${f1(o.x)} ${f1(o.y)}) scale(${f1(o.s)})`;
      if (o.kind === 0) return `<g transform="${t}"><ellipse cx="0" cy="4" rx="32" ry="8" fill="#000" opacity=".1"/><path d="M-26 4 Q-24 -16 -6 -18 Q14 -18 18 4 Z" fill="#9a9384"/><path d="M8 4 Q10 -8 20 -8 Q30 -8 30 4Z" fill="#88826f"/><path d="M-12 -14 Q0 -20 10 -10" stroke="#bdb6a6" stroke-width="3" fill="none" stroke-linecap="round"/></g>`;
      if (o.kind === 1) return `<g transform="${t}"><ellipse cx="0" cy="3" rx="22" ry="6" fill="#000" opacity=".1"/><rect x="-12" y="-14" width="24" height="17" rx="3" fill="#7a5534"/><ellipse cx="0" cy="-14" rx="12" ry="4" fill="#b58b5c"/><path d="M-6 -14 a6 2 0 0 0 12 0" stroke="#7a5534" fill="none"/><path d="M12 -6 q8 -6 10 -14" stroke="#5f9b4f" stroke-width="2.5" fill="none" stroke-linecap="round"/></g>`;
      return `<g transform="${t}"><ellipse cx="0" cy="3" rx="34" ry="8" fill="#000" opacity=".1"/><circle cx="-16" cy="-10" r="15" fill="#4c8640"/><circle cx="14" cy="-10" r="16" fill="#558f47"/><circle cx="-2" cy="-22" r="17" fill="#5f9b4f"/><circle cx="-8" cy="-16" r="2.5" fill="#e9a3c4"/><circle cx="9" cy="-20" r="2.5" fill="#fff7e8"/></g>`;
    }]);
  }
  const leaf = LEAF[year]!;
  const trees: (Tree | "")[] = h.mounds.map((m, i) => (st.trial?.mound === i ? st.trial.tree : st.pending?.mound === i ? st.pending.tree : m.tree));
  M.forEach((m, i) => items.push([m.y, () => {
    const mound = h.mounds[i]!;
    const can = st.plantable && mound.tree === "" && !st.pending;
    const cls = `orchard-spot${can ? " can" : ""}${st.picked === i ? " picked" : ""}`;
    let g = `<g class="${cls}" data-mound="${i}" transform="translate(${f1(m.x)} ${f1(m.y)}) scale(${f1(m.s)})"${can ? ` tabindex="0" role="button"` : ` role="img"`} aria-label="${moundLabel(h, i)}">`;
    g += `<ellipse cx="0" cy="5" rx="38" ry="12" fill="#000" opacity=".12"/><ellipse cx="0" cy="3" rx="34" ry="11" fill="#8a6a45"/><ellipse cx="-3" cy="0" rx="26" ry="7.5" fill="#a3825a"/><path d="M-18 1 q6 -3 12 0 M2 2 q6 -3 12 0" stroke="#7a5b3a" stroke-width="1.4" fill="none" opacity=".6"/>`;
    if (m.wet) g += `<path d="M30 2 q-2 -14 -6 -22 M35 3 q0 -16 2 -26 M40 4 q2 -10 7 -16" stroke="${mound.dried ? "#b8955c" : "#3d6f62"}" stroke-width="2.4" fill="none" stroke-linecap="round"${mound.dried ? ` stroke-dasharray="4 3"` : ""}/>`;
    g += `<ellipse class="orchard-ring" cx="0" cy="2" rx="42" ry="17"/>`;
    const kind = trees[i];
    if (kind) {
      const ghost = st.trial?.mound === i || st.pending?.mound === i;
      const grown = st.trial ? st.trial.grown[i] ?? 0 : st.pending?.mound === i ? 0 : mound.grown;
      const lost = st.trial ? Math.max(0, mound.grown - grown) : 0;
      const shown = st.trial && !ghost ? Math.min(grown, mound.grown) : grown;
      const gain = st.trial && !ghost ? Math.max(0, grown - mound.grown) : 0;
      const css = ghost ? `orchard-ghost${st.pending?.mound === i ? " is-pending" : ""}` : st.fresh.includes(i) ? "orchard-grow" : "";
      g += `<g class="${css}">${treeMarkup(kind, { grown: shown + gain, lost, frosted: kind === "cherry" && mound.frostbit, leaf })}</g>`;
    }
    return g + `<circle cx="0" cy="-30" r="46" fill="transparent"/></g>`;
  }]));
  items.sort((a, b) => a[0] - b[0]).forEach(([, draw]) => { s += draw(); });

  // Bees from each hive to the trees they double.
  trees.forEach((k, i) => {
    if (k !== "hive") return;
    const a = M[i]!;
    h.mounds[i]!.paths.forEach((j) => {
      if (trees[j] !== "apple" && trees[j] !== "cherry") return;
      const b = M[j]!;
      const x1 = a.x, y1 = a.y - 30 * a.s, x2 = b.x, y2 = b.y - 55 * b.s, mx = (x1 + x2) / 2, my = Math.min(y1, y2) - 30;
      const d = `M${f1(x1)} ${f1(y1)} Q${f1(mx)} ${f1(my)} ${f1(x2)} ${f1(y2)}`;
      s += `<path class="orchard-beeline" d="${d}"/>`;
      if (!st.reduced) s += `<circle r="3.2" fill="#2b2410"><animateMotion dur="${(2.2 + ((i + j) % 5) * 0.3).toFixed(1)}s" repeatCount="indefinite" path="${d} Q${f1(mx)} ${f1(my - 20)} ${f1(x1)} ${f1(y1)}"/></circle>`;
    });
  });
  s += over;
  // A split-rail fence along the near edge.
  let fx = "";
  const fy = v.h - 14;
  for (let x = 10; x < v.w; x += 70) fx += `<rect x="${x}" y="${fy - 30}" width="7" height="34" rx="2" fill="#8a6a45"/>`;
  s += `<g opacity=".9"><path d="M0 ${fy - 24} H${v.w} M0 ${fy - 10} H${v.w}" stroke="#a3825a" stroke-width="5"/>${fx}</g>`;
  s += `<rect class="orchard-dusk" width="${v.w}" height="${v.h}" pointer-events="none"/>`;
  s += labels;
  const title = done ? "The harvest is in" : YEAR[year]!;
  const small = done ? "Two years on the hillside" : `Year ${h.season <= 4 ? 1 : 2} · season ${h.season} of 8`;
  const tx = L.portrait ? 24 : v.w * 0.17 + 16;
  s += `<g pointer-events="none"><text class="orchard-scenetext" x="${tx}" y="${L.portrait ? 48 : 46}" font-size="${L.portrait ? 34 : 36}" font-weight="800">${title}</text><text class="orchard-scenetext" x="${tx}" y="${L.portrait ? 76 : 72}" font-size="16" font-weight="500" style="stroke-width:4px">${small}</text></g>`;
  const { bx, by } = basketBox(L);
  s += `<g transform="translate(${bx} ${by})" pointer-events="none"><g class="orchard-basket">`
    + `<path d="M8 40 H142 L130 84 Q128 92 120 92 H30 Q22 92 20 84 Z" fill="#b5864f"/><path d="M14 52 H136 M18 64 H132 M22 76 H128" stroke="#8a6234" stroke-width="3"/>`
    + `<path d="M30 40 Q75 -6 120 40" fill="none" stroke="#8a6234" stroke-width="5"/>`
    + `<circle cx="48" cy="38" r="9" fill="#d1362b"/><circle cx="66" cy="34" r="8" fill="#8e1c3a"/><circle cx="84" cy="37" r="9" fill="#d1362b"/><ellipse cx="102" cy="36" rx="6" ry="9" fill="#8a5a2b"/>`
    + `</g>`
    + `<text class="orchard-scenetext" x="75" y="${L.portrait ? 112 : 110}" text-anchor="middle" font-size="15" style="stroke-width:4px">harvest</text></g>`;
  return `<svg viewBox="0 0 ${v.w} ${v.h}" role="group" aria-label="The hillside orchard, season ${h.season} of 8">${s}</svg>`;
}
