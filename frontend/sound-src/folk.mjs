// Folk instruments and sounds for Relay Worlds, built on dsp.mjs. Every one is synthesized: no samples.
// Each function returns a mono Float32Array at SR.
import { SR, TAU, hz, noise, rand, saw, filter } from "./dsp.mjs";

const buf = (sec) => new Float32Array(Math.max(1, Math.floor(sec * SR)));
const env = (t, a, dur, r) => Math.min(1, t / a) * (t > dur ? Math.exp(-(t - dur) / r) : 1);

/** A plucked string (Karplus-Strong) with a tuned fractional delay. `ring` is the seconds to fall 60 dB. */
function string(f, dur, { bright = 0.5, ring = 2, position = 0.13, mute = 0.08 } = {}) {
  const o = buf(dur + ring * 0.6);
  const period = SR / f;
  const n = Math.max(2, Math.floor(period - 0.6));
  const d = period - 0.5 - n;
  const C = (1 - d) / (1 + d);
  const loss = 10 ** (-3 / (f * ring));
  const line = new Float32Array(n);
  // The excitation: noise darkened by brightness, with a comb for where the string was plucked.
  const ex = new Float32Array(n);
  let lp = 0;
  for (let i = 0; i < n; i++) { lp += (0.15 + bright * 0.85) * (noise() - lp); ex[i] = lp; }
  const shift = Math.max(1, Math.round(n * position));
  for (let i = 0; i < n; i++) line[i] = ex[i] - 0.9 * ex[(i + shift) % n];
  let pos = 0, prev = 0, x1 = 0, y1 = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    const out = line[pos];
    const avg = 0.5 * (out + prev);
    prev = out;
    const ap = C * avg + x1 - C * y1;
    x1 = avg; y1 = ap;
    const damp = t > dur ? Math.exp(-1 / (mute * SR)) : 1;
    line[pos] = ap * loss * damp;
    o[i] = out;
    pos = (pos + 1) % n;
  }
  return o;
}

/** A harp: a long, round pluck. */
export function harp(f, dur = 2, vel = 1) {
  const o = string(f, dur, { bright: 0.35 + 0.3 * vel, ring: 2.6, position: 0.18 });
  // The soundboard: two wooden resonances under the string.
  const a = filter(Float32Array.from(o), "bp", 210, 1.6);
  const b = filter(Float32Array.from(o), "bp", 560, 1.3);
  for (let i = 0; i < o.length; i++) o[i] = (o[i] * 0.75 + a[i] * 0.55 + b[i] * 0.35) * vel * 0.9;
  return filter(o, "lp", 3800);
}

/** A lute: shorter and woodier, with a body. */
export function lute(f, dur = 0.5, vel = 1) {
  const s = string(f, dur, { bright: 0.55 + 0.3 * vel, ring: 1.1, position: 0.11, mute: 0.05 });
  const a = filter(Float32Array.from(s), "bp", 260, 1.8);
  const b = filter(Float32Array.from(s), "bp", 1100, 1.4);
  const o = new Float32Array(s.length);
  for (let i = 0; i < o.length; i++) o[i] = (s[i] * 0.7 + a[i] * 0.9 + b[i] * 0.4) * vel;
  return filter(o, "lp", 4200);
}

/** A tin whistle: a breathy near-sine with a chiff on the attack and a late vibrato. `low` darkens it into a low whistle. */
export function whistle(f, dur, { low = false, vel = 1, vib = true } = {}) {
  const o = buf(dur + 0.1);
  const breath = buf(dur + 0.1);
  for (let i = 0; i < breath.length; i++) breath[i] = noise();
  filter(breath, "bp", f * 1.02, low ? 5 : 7);
  const chiff = buf(0.05);
  for (let i = 0; i < chiff.length; i++) chiff[i] = noise();
  filter(chiff, "bp", f * 2.1, 2);
  let p = 0;
  const h2 = low ? 0.12 : 0.22, h3 = low ? 0.03 : 0.07;
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    const depth = vib ? 0.006 * Math.min(1, Math.max(0, (t - 0.28) / 0.3)) : 0;
    p += (f * (1 + depth * Math.sin(TAU * 5.4 * t))) / SR;
    const ph = TAU * p;
    const s = Math.sin(ph) + h2 * Math.sin(2 * ph) + h3 * Math.sin(3 * ph);
    const ch = i < chiff.length ? chiff[i] * 0.5 * (1 - i / chiff.length) : 0;
    o[i] = (s * 0.55 + breath[i] * (low ? 0.6 : 0.45) + ch) * env(t, low ? 0.04 : 0.022, dur, 0.04) * vel;
  }
  return filter(o, "lp", low ? 2600 : 6000);
}

/** A hurdy-gurdy drone: rosined saws through a nasal body, the wheel wobbling the bow pressure. */
export function drone(notes, dur, { bright = 1, wheel = 2.7 } = {}) {
  const o = buf(dur + 0.9);
  const vs = notes.map((m) => ({ f: hz(m), p: rand(), ph: rand() * TAU }));
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    let s = 0;
    for (const v of vs) {
      const dt = v.f / SR;
      v.p = (v.p + dt) % 1;
      s += saw(v.p, dt) * (1 + 0.12 * Math.sin(TAU * wheel * t + v.ph));
    }
    o[i] = (s / vs.length) * env(t, 0.6, dur, 0.5);
  }
  const body = filter(Float32Array.from(o), "bp", 720, 2.2);
  const rosin = new Float32Array(o.length);
  for (let i = 0; i < rosin.length; i++) rosin[i] = noise() * 0.04 * Math.abs(o[i]);
  filter(rosin, "bp", 2600, 1.2);
  for (let i = 0; i < o.length; i++) o[i] = o[i] * 0.5 + body[i] * 0.9 * bright + rosin[i];
  return filter(o, "lp", 1400 + 900 * bright, 0.8);
}

/** A frame drum (bodhran): `low` is the full stroke, otherwise a tap near the rim. */
export function frame(low = true, vel = 1) {
  const len = low ? 0.6 : 0.18;
  const o = buf(len);
  const skin = buf(len);
  for (let i = 0; i < skin.length; i++) skin[i] = noise();
  filter(skin, "lp", low ? 500 : 1600);
  let ph = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    const f = low ? 64 + 50 * Math.exp(-t / 0.035) : 150 + 40 * Math.exp(-t / 0.02);
    ph += (TAU * f) / SR;
    o[i] = (Math.sin(ph) * Math.exp(-t / (low ? 0.28 : 0.07)) + skin[i] * (low ? 0.5 : 0.7) * Math.exp(-t / (low ? 0.05 : 0.025))) * Math.min(1, t / 0.002) * vel * (low ? 0.65 : 1);
  }
  return o;
}

/** A tabor: a small high drum with a snare string across it. */
export function tabor(vel = 1) {
  const o = buf(0.25);
  const wire = buf(0.25);
  for (let i = 0; i < wire.length; i++) wire[i] = noise();
  filter(wire, "bp", 3200, 0.9);
  let ph = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    ph += (TAU * (240 + 60 * Math.exp(-t / 0.01))) / SR;
    o[i] = (Math.sin(ph) * Math.exp(-t / 0.08) + wire[i] * 0.6 * Math.exp(-t / 0.07)) * Math.min(1, t / 0.001) * vel;
  }
  return o;
}

/** Bells. A hand bell has the church-bell partials (hum, prime, tierce, quint, nominal); a glass bell rings longer and purer. */
export function bell(f, { glass = false, vel = 1, ring = 1 } = {}) {
  const parts = glass
    ? [[1, 1, 3.2], [2.32, 0.4, 1.6], [4.25, 0.22, 0.8], [6.63, 0.1, 0.4]]
    : [[0.5, 0.35, 3], [1, 1, 2.4], [1.2, 0.45, 1.5], [1.5, 0.3, 1.1], [2, 0.55, 0.9], [2.51, 0.2, 0.5], [3.01, 0.15, 0.35]];
  const len = (glass ? 3.6 : 3) * ring;
  const o = buf(len);
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    let s = 0;
    for (const [m, a, d] of parts) s += a * Math.sin(TAU * f * m * t) * Math.exp(-t / (d * ring));
    if (t < 0.004) s += noise() * 0.3;
    o[i] = s * 0.45 * vel * Math.min(1, t / 0.0015);
  }
  return o;
}

/** Wind: noise through a slowly wandering band. */
export function wind(dur, { lo = 280, hi = 900, gust = 0.13 } = {}) {
  const o = buf(dur);
  for (let i = 0; i < o.length; i++) o[i] = noise();
  const ph = rand() * TAU;
  filter(o, "bp", (t) => lo + (hi - lo) * (0.5 + 0.5 * Math.sin(TAU * gust * t + ph)) * (0.7 + 0.3 * Math.sin(TAU * gust * 2.3 * t)), 1.6);
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    o[i] *= (0.6 + 0.4 * Math.sin(TAU * gust * 0.7 * t + ph)) * Math.min(1, t / 1.5, (dur - t) / 1.5);
  }
  return o;
}

/** One bird: a few quick upward chirps. */
export function bird(seed = 0) {
  const n = 2 + Math.floor(rand() * 3);
  const base = 2800 + rand() * 1400 + seed * 200;
  const o = buf(n * 0.13 + 0.1);
  for (let k = 0; k < n; k++) {
    const s0 = Math.floor(k * 0.13 * SR);
    let ph = 0;
    const len = 0.06 + rand() * 0.03;
    for (let i = 0; i < len * SR; i++) {
      const t = i / SR;
      ph += (TAU * (base + 1800 * (t / len) ** 0.6)) / SR;
      o[s0 + i] += Math.sin(ph) * Math.sin(Math.PI * (t / len)) * 0.35;
    }
  }
  return o;
}

/** A hall full of people, heard from the doorway. */
export function murmur(dur) {
  const o = buf(dur);
  for (let v = 0; v < 6; v++) {
    const n = buf(dur);
    for (let i = 0; i < n.length; i++) n[i] = noise();
    const fc = 400 + rand() * 500;
    filter(n, "bp", fc, 3);
    const rate = 2 + rand() * 3, ph = rand() * TAU;
    for (let i = 0; i < n.length; i++) {
      const t = i / SR;
      o[i] += n[i] * Math.max(0, Math.sin(TAU * rate * t + ph) * Math.sin(TAU * rate * 0.37 * t + ph * 2));
    }
  }
  return filter(o, "lp", 1200);
}

// ---------- Sound effects ----------

const noiseBuf = (sec) => { const o = buf(sec); for (let i = 0; i < o.length; i++) o[i] = noise(); return o; };
const shape = (o, fn) => { for (let i = 0; i < o.length; i++) o[i] *= fn(i / SR); return o; };
const mixInto = (dst, src, at = 0, g = 1) => { const s = Math.floor(at * SR); for (let i = 0; i < src.length && s + i < dst.length; i++) dst[s + i] += src[i] * g; return dst; };

/** A quill scratching three short strokes. */
export function quill() {
  const o = buf(0.7);
  for (const [at, len] of [[0, 0.12], [0.18, 0.09], [0.32, 0.22]]) {
    const n = noiseBuf(len);
    filter(n, "bp", (t) => 3200 + 1500 * (t / len), 3);
    shape(n, (t) => Math.sin(Math.PI * t / len) * (0.6 + 0.4 * Math.sin(TAU * 90 * t)));
    mixInto(o, n, at, 0.9);
  }
  return o;
}

/** Wax pressed: a soft squash and a dull thump. */
export function seal() {
  const o = buf(0.5);
  const n = noiseBuf(0.25);
  filter(n, "lp", 900);
  shape(n, (t) => Math.min(1, t / 0.02) * Math.exp(-t / 0.08));
  mixInto(o, n, 0, 0.7);
  mixInto(o, frame(true, 0.5), 0.01, 0.6);
  return filter(o, "lp", 2500);
}

/** A wooden letter tile set down. */
export function tile(vel = 1) {
  const o = buf(0.12);
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    o[i] = (Math.sin(TAU * 1050 * t) * 0.6 + Math.sin(TAU * 2470 * t) * 0.25) * Math.exp(-t / 0.018) + noise() * 0.3 * Math.exp(-t / 0.003);
  }
  return shape(o, () => vel);
}

/** An iron latch: the lift and the drop. */
export function latch() {
  const o = buf(0.35);
  const clank = (at, f, g) => {
    const c = buf(0.2);
    for (let i = 0; i < c.length; i++) {
      const t = i / SR;
      c[i] = (Math.sin(TAU * f * t) + 0.6 * Math.sin(TAU * f * 2.76 * t) + 0.3 * Math.sin(TAU * f * 5.1 * t)) * Math.exp(-t / 0.04) + noise() * 0.4 * Math.exp(-t / 0.004);
    }
    mixInto(o, c, at, g);
  };
  clank(0, 1900, 0.35);
  clank(0.09, 1250, 0.6);
  return filter(o, "hp", 300);
}

/** The light gutters: a breath that rises and dies, and a muted bell. */
export function gutter(f) {
  const o = buf(1.4);
  const n = noiseBuf(0.7);
  filter(n, "bp", (t) => 1400 - 900 * (t / 0.7), 1.5);
  shape(n, (t) => Math.sin(Math.PI * Math.min(1, t / 0.7)) ** 2);
  mixInto(o, n, 0, 0.6);
  mixInto(o, bell(f, { vel: 0.6, ring: 0.25 }), 0.12, 0.8);
  mixInto(o, bell(f * 0.84, { vel: 0.5, ring: 0.3 }), 0.42, 0.7);
  return o;
}

/** A match struck and catching. */
export function match() {
  const o = buf(0.9);
  const s = noiseBuf(0.12);
  filter(s, "bp", 3400, 1.5);
  shape(s, (t) => Math.exp(-t / 0.05));
  mixInto(o, s, 0, 0.8);
  const w = noiseBuf(0.8);
  filter(w, "lp", (t) => 400 + 1500 * Math.min(1, t / 0.1));
  shape(w, (t) => Math.min(1, t / 0.04) * Math.exp(-t / 0.25));
  mixInto(o, w, 0.08, 0.9);
  return o;
}

/** A page turned. */
export function page() {
  const o = noiseBuf(0.45);
  filter(o, "bp", (t) => 1200 + 3000 * Math.min(1, t / 0.3), 1.1);
  return shape(o, (t) => Math.sin(Math.PI * t / 0.45) * (0.65 + 0.35 * Math.sin(TAU * 34 * t)) * 0.8);
}

/** Coins dropped into a wooden box. */
export function coins(count = 6) {
  const o = buf(0.9);
  for (let k = 0; k < count; k++) {
    const at = 0.04 * k + rand() * 0.05;
    const f = 3800 + rand() * 2400;
    const c = buf(0.35);
    for (let i = 0; i < c.length; i++) {
      const t = i / SR;
      c[i] = (Math.sin(TAU * f * t) + 0.5 * Math.sin(TAU * f * 1.48 * t) + 0.3 * Math.sin(TAU * f * 2.13 * t)) * Math.exp(-t / 0.09);
    }
    mixInto(o, c, at, 0.25 * (1 - k / (count + 2)));
  }
  mixInto(o, frame(false, 0.3), 0.02, 0.5);
  return o;
}

/** A wooden chess piece lifted, or set down. */
export function piece(down = true) {
  const o = buf(0.25);
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    o[i] = down
      ? (Math.sin(TAU * 620 * t) * 0.7 + Math.sin(TAU * 1490 * t) * 0.3) * Math.exp(-t / 0.03) + noise() * 0.35 * Math.exp(-t / 0.004)
      : noise() * 0.2 * Math.exp(-t / 0.012) + Math.sin(TAU * 900 * t) * 0.15 * Math.exp(-t / 0.01);
  }
  if (down) mixInto(o, frame(false, 0.25), 0, 0.5);
  return o;
}

/** Steel on steel: two blades meeting. */
export function steel() {
  const o = buf(1.4);
  const clash = (at, f, g) => {
    const c = buf(1.2);
    for (let i = 0; i < c.length; i++) {
      const t = i / SR;
      c[i] = (Math.sin(TAU * f * t) + 0.7 * Math.sin(TAU * f * 2.13 * t) * Math.exp(-t / 0.4) + 0.5 * Math.sin(TAU * f * 3.91 * t) * Math.exp(-t / 0.2) + 0.35 * Math.sin(TAU * f * 5.37 * t) * Math.exp(-t / 0.1)) * Math.exp(-t / 0.5) * 0.4;
    }
    const scrape = noiseBuf(0.18);
    filter(scrape, "bp", 5200, 2);
    shape(scrape, (t) => Math.exp(-t / 0.05));
    mixInto(c, scrape, 0, 0.6);
    mixInto(o, c, at, g);
  };
  clash(0, 1320, 0.8);
  clash(0.16, 1580, 0.55);
  return filter(o, "hp", 400);
}

/** Soft earth turned over. */
export function earth() {
  const o = buf(0.4);
  for (let k = 0; k < 14; k++) {
    const g = noiseBuf(0.03);
    filter(g, "lp", 700 + rand() * 900);
    shape(g, (t) => Math.exp(-t / 0.008));
    mixInto(o, g, 0.02 + rand() * 0.25, 0.6 * rand());
  }
  return o;
}

/** A spade going in. */
export function spade() {
  const o = earth();
  mixInto(o, frame(true, 0.6), 0.05, 0.7);
  const ring = buf(0.3);
  for (let i = 0; i < ring.length; i++) { const t = i / SR; ring[i] = Math.sin(TAU * 2100 * t) * Math.exp(-t / 0.05) * 0.12; }
  mixInto(o, ring, 0.05);
  return o;
}

/** Frost: ice tinkles falling down a glassy run. */
export function frost(rootMidi) {
  const o = buf(2.4);
  [24, 22, 19, 17, 14, 12, 10, 7].forEach((step, k) => mixInto(o, bell(hz(rootMidi + step), { glass: true, vel: 0.5, ring: 0.35 }), k * 0.07, 0.5));
  for (let k = 0; k < 18; k++) {
    const f = 5000 + rand() * 4000;
    const c = buf(0.06);
    for (let i = 0; i < c.length; i++) { const t = i / SR; c[i] = Math.sin(TAU * f * t) * Math.exp(-t / 0.015); }
    mixInto(o, c, rand() * 1.4, 0.15);
  }
  return o;
}

/** A flood: a rush of water coming up. */
export function flood() {
  const o = noiseBuf(2.6);
  filter(o, "lp", (t) => 300 + 900 * Math.min(1, t / 1.2));
  const bubbles = noiseBuf(2.6);
  filter(bubbles, "bp", 900, 4);
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    o[i] = (o[i] * (0.8 + 0.2 * Math.sin(TAU * 3.1 * t)) + bubbles[i] * 0.5 * (0.5 + 0.5 * Math.sin(TAU * 7.3 * t))) * Math.min(1, t / 0.9, (2.6 - t) / 0.6);
  }
  return o;
}

/** Drought: dry wind and cicadas. */
export function drought() {
  const o = wind(2.6, { lo: 900, hi: 2200, gust: 0.5 });
  const c = noiseBuf(2.6);
  filter(c, "bp", 5400, 6);
  for (let i = 0; i < c.length; i++) {
    const t = i / SR;
    o[i] = o[i] * 0.7 + c[i] * 0.8 * (0.5 + 0.5 * Math.sin(TAU * 42 * t)) * Math.min(1, t / 0.5, (2.6 - t) / 0.5);
  }
  return o;
}

export { mixInto };

// ---------- The storyteller's instruments (the main page) ----------

/** A music box: a plucked steel tine, a bright inharmonic overtone and the click of the comb. */
export function musicBox(f, vel = 1) {
  const o = buf(2.4);
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    const s = Math.sin(TAU * f * t) * Math.exp(-t / 1.3)
      + 0.32 * Math.sin(TAU * f * 3.01 * t) * Math.exp(-t / 0.35)
      + 0.18 * Math.sin(TAU * f * 5.43 * t) * Math.exp(-t / 0.09)
      + (t < 0.003 ? noise() * 0.25 : 0);
    o[i] = s * 0.5 * vel * Math.min(1, t / 0.0008);
  }
  return filter(o, "hp", 180);
}

/** A string section, far off: several detuned bowed voices per note, each with its own vibrato, slow to swell. */
export function strings(notes, dur, { attack = 0.9, release = 1.2, cut = 2400, players = 6 } = {}) {
  const o = buf(dur + release * 2);
  const vs = notes.flatMap((m) => Array.from({ length: players }, () => ({
    f: hz(m) * 2 ** ((rand() - 0.5) * 18 / 1200), p: rand(), rate: 4.6 + rand() * 1.4, ph: rand() * TAU, late: rand() * 0.15,
  })));
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    let s = 0;
    for (const v of vs) {
      const dt = (v.f * (1 + 0.0045 * Math.sin(TAU * v.rate * t + v.ph))) / SR;
      v.p = (v.p + dt) % 1;
      s += saw(v.p, dt) * Math.min(1, Math.max(0, t - v.late) / attack);
    }
    o[i] = (s / vs.length) * (t > dur ? Math.exp(-(t - dur) / release) : 1);
  }
  const body = filter(Float32Array.from(o), "bp", 480, 1.1);
  for (let i = 0; i < o.length; i++) o[i] = o[i] * 0.55 + body[i] * 0.8;
  return filter(filter(o, "lp", cut, 0.6), "hp", 110);
}

/** A horn call: a warm brass voice, softer than dsp's muted horn, with a swell into each note. */
export function hornCall(f, dur, vel = 1) {
  const o = buf(dur + 0.3);
  let p = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    const vib = 1 + 0.004 * Math.sin(TAU * 5 * t) * Math.min(1, Math.max(0, t - 0.3) / 0.4);
    const dt = (f * vib) / SR;
    p = (p + dt) % 1;
    const swell = Math.min(1, t / 0.09) * (0.75 + 0.25 * Math.min(1, t / 0.5));
    o[i] = saw(p, dt) * swell * (t > dur ? Math.exp(-(t - dur) / 0.12) : 1) * vel;
  }
  return filter(filter(o, "lp", (t) => 900 + 1300 * Math.min(1, t / 0.25), 0.9), "hp", 90);
}

/** A kettle drum: a tuned head that sinks a little as it rings. */
export function timpani(f, vel = 1) {
  const o = buf(2.2);
  const skin = buf(0.2);
  for (let i = 0; i < skin.length; i++) skin[i] = noise();
  filter(skin, "lp", 900);
  let ph = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    ph += (TAU * f * (1 + 0.04 * Math.exp(-t / 0.08))) / SR;
    o[i] = (Math.sin(ph) + 0.35 * Math.sin(ph * 1.5) * Math.exp(-t / 0.4) + 0.2 * Math.sin(ph * 1.98) * Math.exp(-t / 0.3)) * Math.exp(-t / 0.9) * vel * 0.8
      + (i < skin.length ? skin[i] * 0.5 * Math.exp(-t / 0.02) * vel : 0);
  }
  return o;
}
