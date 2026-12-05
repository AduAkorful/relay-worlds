// Lantern's room sounds (plan 34 L5): the flint and the catch when a code is right, a lever's clunk, the light
// guttering on a miss, the levers slipping back, and the heavier door when a floor is cleared. Synthesized like
// the rest. Each sound's beats sit on the frames of its animation in src/worlds/lantern.css, noted beside them.
import { SR, TAU, hz, noise, rand, filter } from "./dsp.mjs";
import { bell, wind } from "./folk.mjs";

const buf = (sec) => new Float32Array(Math.max(1, Math.floor(sec * SR)));
const noiseBuf = (sec) => { const o = buf(sec); for (let i = 0; i < o.length; i++) o[i] = noise(); return o; };
const shape = (o, fn) => { for (let i = 0; i < o.length; i++) o[i] *= fn(i / SR); return o; };
const add = (dst, src, at = 0, g = 1) => { const s = Math.floor(at * SR); for (let i = 0; i < src.length && s + i < dst.length; i++) if (s + i >= 0) dst[s + i] += src[i] * g; return dst; };
const drive = (o, k = 2) => { const n = Math.tanh(k); for (let i = 0; i < o.length; i++) o[i] = Math.tanh(o[i] * k) / n; return o; };
const normal = (o, peak = 1) => { let p = 0; for (const v of o) p = Math.max(p, Math.abs(v)); if (p) for (let i = 0; i < o.length; i++) o[i] *= peak / p; return o; };

/** Struck iron: a few inharmonic partials that die fast, with a click on top. */
function iron(f, { decay = 0.05, len = 0.3, click = 0.5, parts = [[1, 1], [2.76, 0.55], [5.4, 0.25], [8.9, 0.12]] } = {}) {
  const o = buf(len);
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    let s = 0;
    for (const [m, a] of parts) s += a * Math.sin(TAU * f * m * t) * Math.exp(-t / (decay / Math.sqrt(m)));
    o[i] = s + noise() * click * Math.exp(-t / 0.0025);
  }
  return o;
}

/** A dull knock of heavy wood, the weight behind a lever or a door. */
function timber(f = 95, decay = 0.09, len = 0.4) {
  const o = buf(len);
  let ph = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    ph += (TAU * (f + f * 1.3 * Math.exp(-t / 0.012))) / SR;
    o[i] = Math.sin(ph) * Math.exp(-t / decay) + 0.4 * Math.sin(TAU * f * 2.6 * t) * Math.exp(-t / (decay * 0.4));
  }
  add(o, shape(filter(noiseBuf(0.05), "lp", 1200), (t) => Math.exp(-t / 0.008)), 0, 0.7);
  return o;
}

// ---------- The solve ----------

/** Steel struck down a flint: a rough scrape and a spray of sparks. */
export function flint(vel = 1) {
  const o = buf(0.35);
  const scrape = noiseBuf(0.07);
  filter(scrape, "bp", (t) => 5200 - 18000 * t, 1.4);
  shape(scrape, (t) => Math.min(1, t / 0.004) * Math.exp(-t / 0.025) * (0.6 + 0.4 * Math.sin(TAU * 230 * t)));
  add(o, scrape, 0, 1);
  for (let k = 0; k < 11; k++) {
    const spark = noiseBuf(0.012);
    filter(spark, "hp", 5000 + rand() * 4000);
    shape(spark, (t) => Math.exp(-t / 0.0012));
    add(o, spark, 0.012 + rand() ** 1.5 * 0.2, 0.55 * (1 - k / 14));
  }
  return shape(normal(o), () => vel);
}

/** The tinder catching: a breath of flame that swells, then settles to a low burn. */
export function kindle(vel = 1, len = 1.1) {
  const o = buf(len);
  const roar = noiseBuf(len);
  filter(roar, "lp", (t) => 350 + 1700 * Math.min(1, t / 0.12) * Math.exp(-Math.max(0, t - 0.15) / 0.35));
  shape(roar, (t) => Math.min(1, t / 0.07) ** 2 * (0.35 + 0.65 * Math.exp(-Math.max(0, t - 0.12) / 0.22)) * Math.exp(-Math.max(0, t - 0.6) / 0.2));
  add(o, roar, 0, 1);
  // The whump of air drawn in as it lights.
  let ph = 0;
  const whump = buf(0.4);
  for (let i = 0; i < whump.length; i++) {
    const t = i / SR;
    ph += (TAU * (70 + 60 * Math.exp(-t / 0.05))) / SR;
    whump[i] = Math.sin(ph) * Math.min(1, t / 0.03) * Math.exp(-t / 0.1);
  }
  add(o, whump, 0.05, 0.8);
  // A few crackles in the new flame.
  for (let k = 0; k < 7; k++) {
    const pop = noiseBuf(0.01);
    filter(pop, "bp", 1500 + rand() * 2500, 1.2);
    shape(pop, (t) => Math.exp(-t / 0.0015));
    add(o, pop, 0.15 + rand() * 0.7, 0.5 * rand());
  }
  return shape(normal(o), () => vel);
}

// ---------- The levers ----------

/** A brass lever thrown: the pawl clicking over its ratchet, then the arm seating against its stop. */
export function lever(vel = 1) {
  const o = buf(0.5);
  [0, 0.032, 0.062].forEach((at, k) => add(o, iron(2600 - k * 180, { decay: 0.012, len: 0.05, click: 0.8 }), at, 0.22 + k * 0.05));
  // lever-arm: a 280 ms swing that overshoots; it strikes the stop at about 110 ms.
  add(o, timber(120, 0.06), 0.105, 0.9);
  add(o, iron(410, { decay: 0.07, len: 0.35, click: 0.6 }), 0.105, 0.55);
  add(o, iron(1310, { decay: 0.16, len: 0.4, click: 0, parts: [[1, 1], [2.4, 0.3]] }), 0.11, 0.12);
  return shape(drive(normal(o), 1.8), () => vel);
}

/** The lever let back up: lighter, the arm springing home and rattling. */
export function leverBack(vel = 1) {
  const o = buf(0.45);
  add(o, iron(2300, { decay: 0.01, len: 0.04, click: 0.8 }), 0, 0.25);
  add(o, timber(150, 0.045), 0.08, 0.55);
  add(o, iron(520, { decay: 0.05, len: 0.3, click: 0.5 }), 0.08, 0.4);
  add(o, iron(560, { decay: 0.03, len: 0.2, click: 0.3 }), 0.15, 0.15);
  return shape(drive(normal(o), 1.5), () => vel * 0.8);
}

/** A wrong order: every thrown lever grinds against its catch, then they all spring back at once. */
export function slip(vel = 1, levers = 4) {
  const o = buf(0.9);
  // lever-slip: the arms swing toward the catch for 200 ms, then fall home by 500 ms.
  const grind = noiseBuf(0.22);
  filter(grind, "bp", (t) => 900 + 2600 * t, 2.5);
  shape(grind, (t) => Math.sin((Math.PI * t) / 0.22) * (0.6 + 0.4 * Math.sin(TAU * 31 * t)));
  add(o, grind, 0, 1.6);
  for (let k = 0; k < levers; k++) {
    const at = 0.4 + k * 0.022 + rand() * 0.01;
    add(o, timber(130 + k * 9, 0.05), at, 0.6);
    add(o, iron(450 + k * 37, { decay: 0.05, len: 0.3, click: 0.5 }), at, 0.35);
  }
  return shape(drive(normal(o), 1.7), () => vel);
}

// ---------- A miss ----------

/** The light gutters: the flame flutters, sputters and shrinks, then a thin hiss as it steadies low. */
export function gutterFlame(vel = 1) {
  const len = 1.2;
  const o = buf(len);
  const flame = noiseBuf(len);
  filter(flame, "bp", (t) => 1100 - 650 * Math.min(1, t / 0.9), 0.9);
  let ph = 0;
  shape(flame, (t) => {
    // try-gutter: the flame squeezes at 30% of its 900 ms, then fades to a third.
    ph += (TAU * (13 - 8 * Math.min(1, t / 0.9))) / SR;
    const flutter = 0.45 + 0.55 * Math.abs(Math.sin(ph));
    return Math.min(1, t / 0.03) * flutter * (t < 0.27 ? 1 : 0.25 + 0.75 * Math.exp(-(t - 0.27) / 0.3)) * Math.exp(-Math.max(0, t - 0.9) / 0.12);
  });
  add(o, flame, 0, 1);
  // The sputter: short damp pops, closer together as it chokes.
  let at = 0.04;
  for (let k = 0; k < 9 && at < 0.8; k++) {
    const pop = noiseBuf(0.02);
    filter(pop, "lp", 900 + rand() * 900);
    shape(pop, (t) => Math.exp(-t / 0.004));
    add(o, pop, at, 0.9 - k * 0.07);
    at += 0.12 - k * 0.008 + rand() * 0.03;
  }
  // The pff at the squeeze.
  const pff = noiseBuf(0.18);
  filter(pff, "lp", (t) => 1400 - 5000 * t);
  shape(pff, (t) => Math.min(1, t / 0.01) * Math.exp(-t / 0.05));
  add(o, pff, 0.25, 1.1);
  return shape(normal(o), () => vel);
}

// ---------- A cleared floor ----------

/** The iron bolt drawn back: a short slide and the clank as it clears the keeper. */
function bolt() {
  const o = buf(0.4);
  const slide = noiseBuf(0.13);
  filter(slide, "bp", (t) => 1800 + 5000 * t, 3);
  shape(slide, (t) => Math.sin((Math.PI * t) / 0.13) ** 0.7);
  add(o, slide, 0, 0.4);
  add(o, iron(780, { decay: 0.07, len: 0.3, click: 0.7 }), 0.13, 0.8);
  add(o, timber(160, 0.04), 0.13, 0.4);
  return o;
}

/** A big hinge turning under weight: stick-slip pulses through the iron's resonances. `speed(t)` is 0 to 1. */
function groan(len, speed) {
  const pulses = buf(len);
  let phase = 0;
  for (let i = 0; i < pulses.length; i++) {
    const t = i / SR;
    const v = speed(t);
    if (v <= 0.02) continue;
    // Slow hinges stutter; faster ones sing.
    phase += (38 + 120 * v + 18 * Math.sin(t * 9) * v) / SR;
    if (phase >= 1) { phase -= 1; pulses[i] = v * (0.8 + 0.4 * rand()); }
  }
  const out = buf(len);
  for (const [f, q, g] of [[520, 6, 1], [1180, 7, 0.6], [2150, 8, 0.35], [3400, 9, 0.15]]) {
    add(out, filter(Float32Array.from(pulses), "bp", (t) => f * (0.94 + 0.12 * speed(t)), q), 0, g);
  }
  return out;
}

/** The floor's door: the bolt, the long groan of the hinges, the slam against the wall, and the cold air below. */
export function heavyDoor(vel = 1) {
  const len = 2.6;
  const o = buf(len);
  add(o, bolt(), 0.02, 0.7);
  // door-swing: 1100 ms from 180 ms, slow at the start and the end, fastest a little past the middle.
  const start = 0.18, swing = 1.1;
  const speed = (t) => {
    const x = (t - start) / swing;
    return x <= 0 || x >= 1 ? 0 : Math.sin(Math.PI * x ** 0.85) ** 1.4;
  };
  add(o, groan(len, speed), 0, 1.5);
  // The weight of the leaf moving the air.
  const body = noiseBuf(len);
  filter(body, "lp", 260);
  shape(body, (t) => speed(t));
  add(o, body, 0, 1);
  // It meets the wall at the end of its swing: a heavy wooden slam, and the ring in its iron straps.
  const stop = start + swing - 0.02;
  add(o, timber(62, 0.18, 0.7), stop, 1.1);
  add(o, timber(118, 0.08), stop + 0.004, 0.5);
  add(o, iron(330, { decay: 0.22, len: 0.9, click: 0.4 }), stop + 0.01, 0.28);
  add(o, iron(347, { decay: 0.12, len: 0.6, click: 0 }), stop + 0.09, 0.1);
  // The draught from the stair below.
  const draught = wind(1.5, { lo: 180, hi: 520, gust: 0.2 });
  shape(draught, (t) => Math.min(1, t / 0.4) * Math.exp(-Math.max(0, t - 0.6) / 0.35));
  add(o, draught, start + 0.55, 0.35);
  return shape(drive(normal(o), 1.4), () => vel);
}

// ---------- The specs ----------

/**
 * Lantern's room sounds as stinger specs for score.mjs's renderer: `put` places a mono sound on the bus.
 * A key's name is the file it becomes in public/audio/score/fx, beside the other shared effects.
 */
export function lanternFx() {
  // The solve: the storyteller's motif (degrees 1, 5, 4, 3 of D Dorian) in glass, one note per lamp as the letters
  // lock (slot-lock peaks at 190 ms, 60 ms apart).
  const LOCK = [74, 81, 79, 77].map((n) => hz(n + 12));
  return {
    kindle: { len: 2.2, peak: 0.65, play: (b) => {
      b.put(flint(), 0.0, { g: 0.85, pan: -0.1, rev: 0.15, loose: false });
      // lantern-flare: the glass is brightest at 30% of 900 ms.
      b.put(kindle(), 0.12, { g: 0.9, rev: 0.3, loose: false });
      LOCK.forEach((f, k) => b.put(bell(f, { glass: true, vel: 0.55, ring: 0.5 }), 0.19 + k * 0.06, { g: 0.32, pan: -0.25 + k * 0.17, rev: 0.45, loose: false }));
    } },
    lever: { len: 0.7, peak: 0.55, room: { wet: 0.08, room: 0.5 }, play: (b) => b.put(lever(), 0.005, { g: 1, rev: 0.12, loose: false }) },
    "lever-back": { len: 0.6, peak: 0.45, room: { wet: 0.08, room: 0.5 }, play: (b) => b.put(leverBack(), 0.005, { g: 1, rev: 0.12, loose: false }) },
    slip: { len: 1.2, peak: 0.6, room: { wet: 0.12, room: 0.55 }, play: (b) => b.put(slip(), 0.005, { g: 1, rev: 0.15, loose: false }) },
    gutter: { len: 1.6, peak: 0.55, room: { wet: 0.15, room: 0.6 }, play: (b) => b.put(gutterFlame(), 0.005, { g: 1, rev: 0.2, loose: false }) },
    "floor-door": { len: 3, peak: 0.65, room: { wet: 0.28, room: 0.82 }, play: (b) => b.put(heavyDoor(), 0.005, { g: 1, rev: 0.35, loose: false }) },
  };
}
