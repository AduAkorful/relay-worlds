// Louder, harder instruments for Relay Worlds: war drums, bowed strings, brass, and the sounds of a fight.
// Built on dsp.mjs. Every one is synthesized: no samples. Each function returns a mono Float32Array at SR.
import { SR, TAU, hz, noise, rand, saw, filter } from "./dsp.mjs";

const buf = (sec) => new Float32Array(Math.max(1, Math.floor(sec * SR)));
const noiseBuf = (sec) => { const o = buf(sec); for (let i = 0; i < o.length; i++) o[i] = noise(); return o; };
const shape = (o, fn) => { for (let i = 0; i < o.length; i++) o[i] *= fn(i / SR); return o; };
const add = (dst, src, at = 0, g = 1) => { const s = Math.floor(at * SR); for (let i = 0; i < src.length && s + i < dst.length; i++) dst[s + i] += src[i] * g; return dst; };
/** Soft clipping: pushes the body of a hit up under its peak, which is what makes it sound hard. */
export const drive = (o, k = 2) => { const n = Math.tanh(k); for (let i = 0; i < o.length; i++) o[i] = Math.tanh(o[i] * k) / n; return o; };
const normal = (o, peak = 1) => { let p = 0; for (const v of o) p = Math.max(p, Math.abs(v)); if (p) for (let i = 0; i < o.length; i++) o[i] *= peak / p; return o; };

// ---------- War drums ----------

/** A great drum struck hard: a falling skin tone, a second head mode, and the slap of the stick. */
export function warDrum(vel = 1, f = 62) {
  const o = buf(0.9);
  const slap = noiseBuf(0.09);
  filter(slap, "bp", 1500, 0.8);
  let ph = 0, ph2 = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    const fr = f * (1 + 1.1 * Math.exp(-t / 0.022));
    ph += (TAU * fr) / SR;
    ph2 += (TAU * fr * 1.59) / SR;
    o[i] = (Math.sin(ph) * Math.exp(-t / 0.26) + 0.45 * Math.sin(ph2) * Math.exp(-t / 0.09)) * Math.min(1, t / 0.0012)
      + (i < slap.length ? slap[i] * 1.1 * Math.exp(-t / 0.014) : 0);
  }
  return shape(drive(o, 2.6), () => vel * 0.95);
}

/** A mid drum, tighter than the great drum. */
export const tom = (f = 118, vel = 1) => shape(warDrum(1, f).subarray(0, Math.floor(0.4 * SR)), (t) => vel * 0.8 * Math.exp(-t / 0.16));

/** Sticks on the drum's iron rim. */
export function rimClick(vel = 1) {
  const o = buf(0.07);
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    o[i] = (noise() * 0.8 + Math.sin(TAU * 2350 * t) * 0.6 + Math.sin(TAU * 3720 * t) * 0.35) * Math.exp(-t / 0.009);
  }
  return shape(filter(o, "hp", 900), () => vel * 0.7);
}

// ---------- Bowed strings and brass ----------

function bowed(f, dur, { attack, release, players, spread, vib, bite }) {
  const o = buf(dur + release * 3);
  const vs = Array.from({ length: players }, () => ({ f: f * 2 ** ((rand() - 0.5) * spread / 1200), p: rand(), rate: 5 + rand() * 1.2, ph: rand() * TAU }));
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    const depth = vib * Math.min(1, Math.max(0, t - 0.16) / 0.25);
    let s = 0;
    for (const v of vs) {
      const dt = (v.f * (1 + depth * Math.sin(TAU * v.rate * t + v.ph))) / SR;
      v.p = (v.p + dt) % 1;
      s += saw(v.p, dt);
    }
    o[i] = (s / players) * Math.min(1, t / attack) * (t > dur ? Math.exp(-(t - dur) / release) : 1);
  }
  // The rosin catching at the start of the stroke.
  const scratch = noiseBuf(0.05);
  filter(scratch, "bp", Math.min(5200, f * 6), 1.2);
  shape(scratch, (t) => Math.exp(-t / 0.012));
  add(o, scratch, 0, bite);
  return o;
}

function wooden(o, low, high, cut) {
  const a = filter(Float32Array.from(o), "bp", low, 1.4);
  const b = filter(Float32Array.from(o), "bp", high, 1.6);
  for (let i = 0; i < o.length; i++) o[i] = o[i] * 0.55 + a[i] * 0.8 + b[i] * 0.65;
  return filter(filter(o, "lp", cut, 0.7), "hp", 60);
}

/** A short, hard bow stroke from a low string section: the driving figure under a fight. */
export function spiccato(midi, vel = 1) {
  const o = bowed(hz(midi), 0.085, { attack: 0.006, release: 0.035, players: 5, spread: 16, vib: 0, bite: 0.5 * vel });
  return shape(drive(wooden(o, 320, 1300, 1700 + 2300 * vel), 1.6), () => vel * 0.9);
}

/** A fiddle: one bowed voice with a quick start and a singing vibrato. */
export function fiddle(f, dur, vel = 1) {
  const o = bowed(f, dur, { attack: 0.022, release: 0.04, players: 2, spread: 7, vib: 0.007, bite: 0.4 });
  return shape(wooden(o, 520, 2400, 5200), () => vel);
}

/** A hurdy-gurdy lead: the fiddle with the wheel's buzzing bridge on each push. */
export function gurdy(f, dur, vel = 1) {
  const o = bowed(f, dur, { attack: 0.012, release: 0.03, players: 3, spread: 12, vib: 0.002, bite: 0.35 });
  const buzz = Float32Array.from(o);
  for (let i = 0; i < buzz.length; i++) buzz[i] = Math.sign(buzz[i]) * Math.max(0, Math.abs(buzz[i]) - 0.2);
  filter(buzz, "bp", 2100, 1.1);
  for (let i = 0; i < o.length; i++) { const t = i / SR; o[i] += buzz[i] * 1.4 * Math.exp(-t / 0.09); }
  return shape(wooden(o, 700, 1700, 4200), () => vel);
}

/** Massed brass: detuned voices whose filter blares open as the note starts. */
export function brass(notes, dur, { vel = 1, attack = 0.03, release = 0.09, open = 2600 } = {}) {
  const o = buf(dur + release * 3);
  const vs = notes.flatMap((m) => [-9, 0, 8].map((c) => ({ f: hz(m) * 2 ** (c / 1200), p: rand() })));
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    const bend = 1 - 0.025 * Math.exp(-t / 0.03);
    let s = 0;
    for (const v of vs) { const dt = (v.f * bend) / SR; v.p = (v.p + dt) % 1; s += saw(v.p, dt); }
    o[i] = (s / vs.length) * Math.min(1, t / attack) * (t > dur ? Math.exp(-(t - dur) / release) : 1);
  }
  filter(o, "lp", (t) => 350 + open * Math.min(1, t / (attack * 2)) * (0.55 + 0.45 * Math.exp(-t / 0.4)) * (0.5 + vel / 2), 1.1);
  return shape(drive(filter(o, "hp", 80), 2.2), () => vel * 0.85);
}

/** A war horn: one great low voice that swells and splits at the top. */
export function warHorn(midi, dur, vel = 1) {
  return brass([midi - 12, midi, midi + 7], dur, { vel, attack: 0.22, release: 0.18, open: 1700 });
}

// ---------- Voices ----------

/** A choir of low voices holding a vowel: many detuned throats shaped by its two resonances. */
export function choir(notes, dur, { vowel = "o", attack = 0.7, release = 0.8, vel = 1, players = 5 } = {}) {
  const o = buf(dur + release * 2);
  const vs = notes.flatMap((m) => Array.from({ length: players }, () => ({
    f: hz(m) * 2 ** ((rand() - 0.5) * 22 / 1200), p: rand(), rate: 4.4 + rand() * 1.4, ph: rand() * TAU,
  })));
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    let s = 0;
    for (const v of vs) {
      const dt = (v.f * (1 + 0.006 * Math.sin(TAU * v.rate * t + v.ph))) / SR;
      v.p = (v.p + dt) % 1;
      s += saw(v.p, dt);
    }
    o[i] = (s / vs.length) * Math.min(1, t / attack) * (t > dur ? Math.exp(-(t - dur) / release) : 1);
  }
  const [f1, f2] = { o: [450, 800], a: [660, 1100], u: [350, 700] }[vowel];
  const a = filter(Float32Array.from(o), "bp", f1, 4);
  const b = filter(Float32Array.from(o), "bp", f2, 5);
  for (let i = 0; i < o.length; i++) o[i] = o[i] * 0.12 + a[i] * 1.5 + b[i] * 0.95;
  return shape(filter(o, "lp", 2600), () => vel);
}

// ---------- The fight ----------

/** Metal struck: many unrelated partials, close pairs beating against each other, each dying at its own speed. */
function metal(len, { lo, hi, count, ring }) {
  const o = buf(len);
  for (let k = 0; k < count; k++) {
    const f = lo * (hi / lo) ** rand();
    const decay = ring * (0.15 + 0.85 * rand() ** 2);
    const a = 0.35 + 0.65 * rand();
    const beat = 1 + 0.002 + rand() * 0.009;
    const p = rand() * TAU, q = rand() * TAU;
    for (let i = 0; i < o.length; i++) {
      const t = i / SR;
      o[i] += a * (Math.sin(TAU * f * t + p) + 0.7 * Math.sin(TAU * f * beat * t + q)) * Math.exp(-t / decay);
    }
  }
  return normal(o);
}

/** Two blades meeting: the crack of contact, the bright ring, the body of the blow and the edges grinding off. */
export function clash(vel = 1, { ring = 0.32, pitch = 1 } = {}) {
  const o = buf(ring * 3 + 0.2);
  add(o, metal(ring * 3, { lo: 1100 * pitch, hi: 9500, count: 26, ring }), 0, 0.75);
  add(o, shape(filter(noiseBuf(0.05), "hp", 1800), (t) => Math.exp(-t / 0.006)), 0, 1.5);
  add(o, metal(0.25, { lo: 260 * pitch, hi: 900, count: 7, ring: 0.07 }), 0, 0.6);
  const grind = noiseBuf(0.2);
  filter(grind, "bp", (t) => 6500 - 12000 * t, 2.5);
  shape(grind, (t) => Math.exp(-t / 0.055) * (0.55 + 0.45 * Math.sin(TAU * 95 * t)));
  add(o, grind, 0.012, 0.9);
  return shape(drive(normal(o), 2.4), () => vel * 0.9);
}

/** A blade or haft cutting the air. */
export function swish(len = 0.2, vel = 1, { lo = 500, hi = 3800 } = {}) {
  const o = noiseBuf(len);
  filter(o, "bp", (t) => lo + (hi - lo) * Math.sin(Math.PI * Math.min(1, (t / len) * 0.75)), 2.2);
  shape(o, (t) => Math.sin(Math.PI * Math.min(1, t / len)) ** 3);
  return shape(normal(o), () => vel * 0.75);
}

/** A blow landing on a wooden, iron-bound shield. */
export function shieldHit(vel = 1) {
  const o = buf(0.5);
  let ph = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    ph += (TAU * (92 + 130 * Math.exp(-t / 0.018))) / SR;
    o[i] = Math.sin(ph) * Math.exp(-t / 0.11) + (Math.sin(TAU * 286 * t) * 0.55 + Math.sin(TAU * 463 * t) * 0.4 + Math.sin(TAU * 741 * t) * 0.2) * Math.exp(-t / 0.05);
  }
  add(o, shape(filter(noiseBuf(0.1), "lp", 2600), (t) => Math.exp(-t / 0.018)), 0, 1.1);
  add(o, metal(0.2, { lo: 900, hi: 3400, count: 8, ring: 0.05 }), 0, 0.35);
  return shape(drive(normal(o), 2.8), () => vel);
}

/** A heavy blow into armour: a deep punch under crushed plate. */
export function smash(vel = 1) {
  const o = buf(0.8);
  let ph = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    ph += (TAU * (46 + 150 * Math.exp(-t / 0.025))) / SR;
    o[i] = Math.sin(ph) * Math.exp(-t / 0.17) * 1.4;
  }
  add(o, shape(filter(noiseBuf(0.25), "lp", 1900), (t) => Math.exp(-t / 0.04)), 0, 1);
  add(o, metal(0.45, { lo: 380, hi: 4200, count: 16, ring: 0.09 }), 0.006, 0.6);
  return shape(drive(normal(o), 3.2), () => vel);
}

/** Stone grinding into stone: a boom and a spill of rubble. */
export function stone(vel = 1) {
  const o = buf(1);
  add(o, smash(1), 0, 0.8);
  for (let k = 0; k < 46; k++) {
    const g = noiseBuf(0.05);
    filter(g, "bp", 220 + rand() * 1700, 1.4);
    shape(g, (t) => Math.exp(-t / (0.006 + rand() * 0.002)));
    add(o, g, rand() ** 1.7 * 0.55, 1.6 * (1 - k / 70));
  }
  return shape(drive(normal(o), 2.2), () => vel);
}

/** A thrust driven home: the point punching through. */
export function pierce(vel = 1) {
  const o = buf(0.4);
  add(o, swish(0.09, 1, { lo: 900, hi: 6000 }), 0, 0.7);
  add(o, shape(filter(noiseBuf(0.07), "bp", 2400, 1.2), (t) => Math.exp(-t / 0.014)), 0.065, 1.8);
  add(o, shieldHit(0.8), 0.07, 0.8);
  add(o, metal(0.2, { lo: 2200, hi: 7000, count: 9, ring: 0.07 }), 0.07, 0.4);
  return shape(normal(o), () => vel);
}

/** An armoured body going down, and its gear scattering. */
export function bodyFall(vel = 1) {
  const o = buf(1.1);
  add(o, smash(0.7), 0, 0.7);
  add(o, shieldHit(0.5), 0.13, 0.6);
  for (let k = 0; k < 11; k++) add(o, metal(0.25, { lo: 700 + rand() * 900, hi: 6000, count: 6, ring: 0.05 }), 0.05 + rand() ** 1.4 * 0.55, 0.34 * (1 - k / 15));
  add(o, shape(filter(noiseBuf(0.5), "lp", 800), (t) => Math.exp(-t / 0.12)), 0.05, 0.4);
  return shape(normal(o), () => vel * 0.9);
}

/** A weapon knocked loose, ringing on the flagstones. */
export function dropped(vel = 1) {
  const o = buf(0.9);
  [0, 0.17, 0.27, 0.33, 0.37].forEach((at, k) => add(o, metal(0.4, { lo: 1500, hi: 7000, count: 9, ring: 0.1 / (k + 1) + 0.02 }), at, 0.8 / (k + 1.2)));
  return shape(normal(o), () => vel * 0.6);
}

/** Armoured feet closing the distance. */
export function charge(len = 0.32, vel = 1) {
  const o = buf(len + 0.2);
  for (let k = 0; k < 3; k++) {
    const at = (k * len) / 3;
    add(o, shape(filter(noiseBuf(0.09), "lp", 700 + k * 180), (t) => Math.exp(-t / 0.018)), at, 0.7 + k * 0.2);
    add(o, metal(0.1, { lo: 1800, hi: 5200, count: 5, ring: 0.02 }), at + 0.01, 0.2);
  }
  return shape(normal(o), () => vel * 0.65);
}

/** A horse at the gallop. */
export function gallop(vel = 1) {
  const o = buf(0.6);
  for (const [at, f, g] of [[0, 900, 0.75], [0.075, 760, 0.85], [0.15, 640, 1], [0.27, 880, 0.9], [0.34, 700, 1]]) {
    const hoof = buf(0.12);
    for (let i = 0; i < hoof.length; i++) { const t = i / SR; hoof[i] = (Math.sin(TAU * f * t) * 0.5 + Math.sin(TAU * 130 * t)) * Math.exp(-t / 0.022); }
    add(hoof, shape(filter(noiseBuf(0.04), "lp", 2200), (t) => Math.exp(-t / 0.007)), 0, 0.8);
    add(o, hoof, at, g);
  }
  return shape(drive(normal(o), 1.8), () => vel * 0.85);
}

/** A great iron bell of alarm, for a king in danger. */
export function anvil(vel = 1) {
  const o = buf(1.4);
  add(o, metal(1.4, { lo: 520, hi: 4800, count: 14, ring: 0.5 }), 0, 0.9);
  add(o, shape(filter(noiseBuf(0.03), "hp", 1200), (t) => Math.exp(-t / 0.005)), 0, 1.2);
  return shape(drive(normal(o), 1.8), () => vel * 0.8);
}

/** A crowd's roar: many throats as bands of noise that surge. */
export function roar(len = 2.4, vel = 1) {
  const o = buf(len);
  for (let v = 0; v < 14; v++) {
    const n = noiseBuf(len);
    const fc = 330 + rand() * 900;
    filter(n, "bp", (t) => fc * (1 + 0.25 * Math.sin(Math.PI * Math.min(1, t / (len * 0.6)))), 5);
    const rate = 1.5 + rand() * 4, ph = rand() * TAU;
    for (let i = 0; i < o.length; i++) { const t = i / SR; o[i] += n[i] * (0.65 + 0.35 * Math.sin(TAU * rate * t + ph)); }
  }
  shape(o, (t) => Math.min(1, t / 0.25) * Math.min(1, (len - t) / (len * 0.45)));
  return shape(normal(o), () => vel * 0.7);
}

// ---------- A capture, beat by beat ----------

/**
 * The sounds of one capture, keyed to the beats of the hall's choreography (src/duel/fight.ts).
 * Each beat is a list of [seconds into the beat, sound, gain].
 */
export function captureBeats(attacker, victim, upset = false) {
  const beats = {
    approach: attacker === "n" ? [[0, gallop(), 0.9]] : [[0, charge(), 0.9]],
    // The defender strikes first: the weapon winds up, then meets the attacker's guard.
    strike: [[0, swish(0.17), 0.8], [0.12, victim === "r" ? shieldHit() : clash(0.85, { ring: 0.2, pitch: 1.15 }), 0.85]],
    answer: {
      p: [[0.04, shieldHit(0.7), 0.7], [0.07, clash(0.6, { ring: 0.12, pitch: 0.8 }), 0.6]],
      n: [[0, swish(0.14, 0.8, { lo: 300, hi: 1800 }), 0.8]],
      b: [[0.05, clash(1, { ring: 0.3, pitch: 1.3 }), 0.9]],
      r: [[0.02, shieldHit(), 0.9], [0.05, clash(0.5, { ring: 0.1, pitch: 0.7 }), 0.6]],
      q: [[0, swish(0.2, 1, { lo: 900, hi: 5500 }), 0.9]],
      k: [[0.05, clash(1, { ring: 0.25, pitch: 0.65 }), 0.95]],
    }[attacker],
    upset: upset ? [[0.02, smash(0.7), 0.8], [0.1, clash(0.5, { ring: 0.15 }), 0.5]] : [],
    finish: {
      p: [[0.08, pierce(), 1]],
      n: [[0, swish(0.18, 0.8, { lo: 250, hi: 1500 }), 0.8], [0.19, smash(), 1.05]],
      b: [[0.02, swish(0.14, 1, { lo: 1200, hi: 6500 }), 1], [0.13, clash(1, { ring: 0.45, pitch: 1.1 }), 1]],
      r: [[0.12, stone(), 1.15]],
      q: [[0.02, swish(0.22, 1, { lo: 800, hi: 6000 }), 1], [0.1, clash(0.75, { ring: 0.2, pitch: 1.35 }), 0.8], [0.22, clash(1, { ring: 0.5, pitch: 1 }), 1]],
      k: [[0, swish(0.22, 1, { lo: 200, hi: 1600 }), 1], [0.22, smash(), 1.15], [0.23, clash(0.8, { ring: 0.35, pitch: 0.55 }), 0.7]],
    }[attacker],
    fall: [[0.2, bodyFall(), 0.9], [0.24, dropped(), 0.7]],
  };
  return beats;
}

/** How long each beat of the choreography lasts, in seconds, as src/duel/fight.ts times it. */
export function beatLengths(attacker, upset = false) {
  return {
    approach: 0.33,
    strike: 0.19,
    answer: { n: 0.18, q: 0.2, r: 0.16 }[attacker] ?? 0.16,
    upset: upset ? 0.26 : 0,
    finish: { p: 0.2, n: 0.24, b: 0.2, r: 0.17, q: 0.26, k: 0.26 }[attacker],
    fall: 0.32,
  };
}
