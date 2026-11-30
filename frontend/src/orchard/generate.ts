// A port of realms/lib/orchard/hillside.gno's Generate, for practice only. A practice
// hillside is drawn in the browser and never sent to a chain; a run's hillside is always
// the realm's. The test checks this port against the realm's pinned descriptions.
import type { Hillside, Mound, Season, Tree, Weather } from "../chain/orchard";

const FROST = 1, FLOOD = 2, DROUGHT = 3, FAIR = 0;
const TREES: Tree[] = ["apple", "cherry", "pine", "hive"];
const WEATHERS: Weather[] = ["fair", "frost", "flood", "drought"];
const PLACES: Record<number, string[]> = {
  [FROST]: ["Cold Hollow", "the High Meadow", "Rook Hill", "the Shaded Dip", "Ash Rise"],
  [FLOOD]: ["the Lower Ford", "Mill Bend", "Willow Reach", "the Shallows"],
  [DROUGHT]: ["the Upper Run", "Stony Bend", "Heron Reach", "the Long Straight"],
};
const TRIES = 16;
const ZONE_TRIES = 16;
export const HAND = 3;

type Bounds = { cols: number; rows: number; holes: number; weather: number[] };

const BOUNDS: Record<string, Bounds> = {
  gentle: { cols: 5, rows: 4, holes: 2, weather: [FROST, FLOOD, FAIR, FAIR, FAIR, FAIR, FAIR] },
  standard: { cols: 6, rows: 4, holes: 4, weather: [FROST, FROST, FLOOD, FLOOD, DROUGHT, FAIR, FAIR] },
  hard: { cols: 6, rows: 4, holes: 4, weather: [FROST, FROST, FROST, FLOOD, FLOOD, DROUGHT, DROUGHT] },
};

/** The generator's own shape, as the realm keeps it. Trees are 1 to 4, as in the realm. */
export type Drawn = {
  cols: number;
  rows: number;
  slots: number[];
  nudge: number[];
  adj: number[][];
  wet: boolean[];
  stream: number[];
  weather: { kind: number; place: string; hits: number[] }[];
  deck: number[];
};

async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(bytes)));
}

class Stream {
  constructor(private buf: Uint8Array, private off = 0) {}
  async pull(mod: number): Promise<number> {
    if (this.off + 4 > this.buf.length) {
      this.buf = await sha256(this.buf);
      this.off = 0;
    }
    const b = this.buf;
    const draw = ((b[this.off]! << 24) >>> 0) + (b[this.off + 1]! << 16) + (b[this.off + 2]! << 8) + b[this.off + 3]!;
    this.off += 4;
    return draw % mod;
  }
}

function deck(): number[] {
  const out: number[] = [];
  for (const [kind, n] of [[1, 6], [2, 6], [3, 5], [4, 5]] as const) for (let i = 0; i < n; i++) out.push(kind);
  return out;
}

/** Draws a hillside from a seed, as the realm's Generate does. */
export async function generate(seed: Uint8Array, tierId: string): Promise<Drawn> {
  const spec = BOUNDS[tierId];
  if (!spec) throw new Error("Unknown tier.");
  for (let counter = 0; counter < TRIES; counter++) {
    const h = await construct(seed, counter, spec);
    if (h) return h;
  }
  throw new Error("The hillside could not be drawn.");
}

async function construct(seed: Uint8Array, counter: number, spec: Bounds): Promise<Drawn | null> {
  const mixed = new Uint8Array(seed.length + 1);
  mixed.set(seed);
  mixed[seed.length] = counter;
  const r = new Stream(await sha256(mixed));
  const h: Drawn = { cols: spec.cols, rows: spec.rows, slots: [], nudge: [], adj: [], wet: [], stream: [], weather: [], deck: [] };
  let at = 1 + (await r.pull(spec.rows - 1));
  for (let c = 0; c < spec.cols; c++) {
    if (c > 0) at = Math.min(spec.rows - 1, Math.max(1, at + (await r.pull(3)) - 1));
    h.stream.push(at);
  }
  const slots = spec.cols * spec.rows;
  const hole = new Array<boolean>(slots).fill(false);
  for (let made = 0; made < spec.holes;) {
    const s = await r.pull(slots);
    if (!hole[s]) { hole[s] = true; made++; }
  }
  const index = new Array<number>(slots).fill(-1);
  for (let s = 0; s < slots; s++) {
    if (hole[s]) continue;
    index[s] = h.slots.length;
    h.slots.push(s);
    h.nudge.push(await r.pull(64));
    const c = s % spec.cols, row = Math.floor(s / spec.cols);
    h.wet.push(row === h.stream[c]! - 1 || row === h.stream[c]!);
  }
  const n = h.slots.length;
  h.adj = Array.from({ length: n }, () => []);
  h.slots.forEach((s, i) => {
    const c = s % spec.cols, row = Math.floor(s / spec.cols);
    if (c + 1 < spec.cols && index[s + 1]! >= 0) { const j = index[s + 1]!; h.adj[i]!.push(j); h.adj[j]!.push(i); }
    if (row + 1 < spec.rows && index[s + spec.cols]! >= 0) { const j = index[s + spec.cols]!; h.adj[i]!.push(j); h.adj[j]!.push(i); }
  });
  if (h.adj.some((paths) => paths.length === 0)) return null;
  if (h.wet.filter(Boolean).length < 4) return null;

  const kinds = [...spec.weather];
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = await r.pull(i + 1);
    [kinds[i], kinds[j]] = [kinds[j]!, kinds[i]!];
  }
  const used: Record<number, number> = {};
  const offset: Record<number, number> = {
    [FROST]: await r.pull(PLACES[FROST]!.length),
    [FLOOD]: await r.pull(PLACES[FLOOD]!.length),
    [DROUGHT]: await r.pull(PLACES[DROUGHT]!.length),
  };
  const struck: Record<number, Set<number>> = { [FROST]: new Set(), [FLOOD]: new Set(), [DROUGHT]: new Set() };
  h.weather = [{ kind: FAIR, place: "", hits: [] }];
  for (const kind of kinds) {
    if (kind === FAIR) { h.weather.push({ kind: FAIR, place: "", hits: [] }); continue; }
    let hits: number[] = [];
    let ok = false;
    for (let attempt = 0; attempt < ZONE_TRIES && !ok; attempt++) {
      hits = await zone(h, kind, r);
      const fresh = hits.filter((i) => !struck[kind]!.has(i) && (kind === FROST || !struck[DROUGHT]!.has(i))).length;
      ok = fresh >= 2 && fresh * 2 >= hits.length;
    }
    if (!ok) return null;
    for (const i of hits) struck[kind]!.add(i);
    const names = PLACES[kind]!;
    h.weather.push({ kind, place: names[(offset[kind]! + (used[kind] ?? 0)) % names.length]!, hits });
    used[kind] = (used[kind] ?? 0) + 1;
  }

  h.deck = deck();
  for (let i = h.deck.length - 1; i > 0; i--) {
    const j = await r.pull(i + 1);
    [h.deck[i], h.deck[j]] = [h.deck[j]!, h.deck[i]!];
  }
  return h;
}

async function zone(h: Drawn, kind: number, r: Stream): Promise<number[]> {
  const hits: number[] = [];
  if (kind === FROST) {
    const center = h.slots[await r.pull(h.slots.length)]!;
    const cc = center % h.cols, cr = Math.floor(center / h.cols);
    h.slots.forEach((s, i) => { if (Math.abs((s % h.cols) - cc) <= 1 && Math.abs(Math.floor(s / h.cols) - cr) <= 1) hits.push(i); });
    return hits;
  }
  const col = await r.pull(h.cols);
  h.slots.forEach((s, i) => { if (h.wet[i] && Math.abs((s % h.cols) - col) <= 1) hits.push(i); });
  return hits;
}

/** The realm's fixture description: lattice, stream, slots, wet mounds, weather, and deck. */
export function describe(h: Drawn): string {
  const slots = h.slots.map((s, i) => `${s}${h.wet[i] ? "w" : ""}`).join(",");
  const weather = h.weather.map((w) => [WEATHERS[w.kind], ...w.hits].join(":")).join(",");
  return `${h.cols}x${h.rows}|${h.stream.join("")}|${slots}|${weather}|${h.deck.map((k) => TREES[k - 1]![0]).join("")}`;
}

/** A fresh practice hillside in the app's shape: nothing planted, both pouches dealt. */
export function startHillside(h: Drawn): { hillside: Hillside; drawn: number } {
  const mounds: Mound[] = h.slots.map((slot, i) => ({
    slot, nudge: h.nudge[i]!, wet: h.wet[i]!, dried: false, frostbit: false, tree: "", grown: -1, paths: [...h.adj[i]!],
  }));
  const almanac: Season[] = h.weather.map((w) => ({ weather: WEATHERS[w.kind]!, place: w.place, hits: [...w.hits] }));
  const tree = (k: number) => TREES[k - 1]!;
  return {
    hillside: {
      cols: h.cols, rows: h.rows, turn: 0, season: 1, seat: "a", stream: [...h.stream], mounds,
      hands: { a: [tree(h.deck[0]!), tree(h.deck[2]!), tree(h.deck[4]!)], b: [tree(h.deck[1]!), tree(h.deck[3]!), tree(h.deck[5]!)] },
      bag: h.deck.length - 2 * HAND, almanac, reports: [], harvest: 0, harvestedAt: 0,
    },
    drawn: 2 * HAND,
  };
}
