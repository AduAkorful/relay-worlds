// Every run gets its own flame, derived only from its run ID, so both players
// (and spectators) see the identical flame for the same run.

export type FlameShape = {
  height: number; // 0.85–1.15, relative tip height
  width: number; // 0.85–1.1, relative body width
  lean: number; // -1…1, tip offset direction
  tongues: number; // 2–4 side tongues
  flickerMs: number; // base flicker period
  coreShift: number; // degrees of hue shift in the hot core
};

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function flameShape(seed: string): FlameShape {
  const random = mulberry32(fnv1a(`relay-worlds/flame/${seed}`));
  const between = (min: number, max: number) => min + (max - min) * random();
  return {
    height: between(0.85, 1.15),
    width: between(0.85, 1.1),
    lean: between(-1, 1),
    tongues: 2 + Math.floor(random() * 3),
    flickerMs: Math.round(between(1100, 1800)),
    coreShift: Math.round(between(-10, 10)),
  };
}

const BASE_X = 50;
const BASE_Y = 140;

/** Outline of one flame body rising from the shared base. */
export function bodyPath(height: number, width: number, lean: number, offsetX = 0): string {
  const w = 24 * width;
  const tipX = BASE_X + offsetX + lean * 14;
  const tipY = BASE_Y - 112 * height;
  const x = BASE_X + offsetX;
  const p = (n: number) => n.toFixed(1);
  return [
    `M${p(x)},${BASE_Y}`,
    `C${p(x - w * 1.05)},${BASE_Y} ${p(x - w * 1.12)},${p(BASE_Y - 30 * height)} ${p(x - w * 0.72)},${p(BASE_Y - 50 * height)}`,
    `C${p(x - w * 0.34)},${p(BASE_Y - 70 * height)} ${p(tipX - w * 0.3)},${p(tipY + 26)} ${p(tipX)},${p(tipY)}`,
    `C${p(tipX + w * 0.34)},${p(tipY + 30)} ${p(x + w * 0.62)},${p(BASE_Y - 66 * height)} ${p(x + w * 0.78)},${p(BASE_Y - 46 * height)}`,
    `C${p(x + w * 1.08)},${p(BASE_Y - 24 * height)} ${p(x + w * 1.02)},${BASE_Y} ${p(x)},${BASE_Y}`,
    "Z",
  ].join(" ");
}

export function tonguePaths(shape: FlameShape): string[] {
  const paths: string[] = [];
  for (let i = 0; i < shape.tongues; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const rank = Math.floor(i / 2) + 1;
    const offset = side * (9 + rank * 4) * shape.width;
    const height = shape.height * (0.55 - rank * 0.08);
    paths.push(bodyPath(height, shape.width * 0.42, side * 0.9 + shape.lean * 0.3, offset));
  }
  return paths;
}
