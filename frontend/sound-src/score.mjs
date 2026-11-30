// The Relay Worlds score (plan 32): every world's looping layers, the main page's opening, the stingers in each
// world's key, and the shared sound effects. Everything is synthesized from a seeded random source.
//
//   node sound-src/score.mjs            renders everything into public/audio/score and writes src/sound/manifest.ts
//   node sound-src/score.mjs lantern    renders one style (the manifest keeps the others)
//
// Needs ffmpeg with libvorbis. Each file is written twice: Ogg Vorbis, and AAC .m4a for Safari.
import { mkdirSync, rmSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SR, hz, rand, reseed, filter, reverb, heartbeat, clap, writeWav } from "./dsp.mjs";
import * as F from "./folk.mjs";

const ROOT = new URL("..", import.meta.url).pathname;
const PUBLIC = join(ROOT, "public/audio/score");
const MANIFEST = join(ROOT, "src/sound/manifest.ts");
const TMP = join(tmpdir(), `relay-score-${process.pid}`);
mkdirSync(TMP, { recursive: true });

// ---------- Music theory ----------

const MODES = { dorian: [0, 2, 3, 5, 7, 9, 10], aeolian: [0, 2, 3, 5, 7, 8, 10], mixolydian: [0, 2, 4, 5, 7, 9, 10] };
const degree = (tonic, mode, d) => tonic + 12 * Math.floor(d / 7) + MODES[mode][((d % 7) + 7) % 7];
// The storyteller's motif, shared by every world: degrees 1, 5, 4, 3 of the world's own mode.
const MOTIF = [0, 4, 3, 2];

// ---------- Buses ----------

/** A stereo bus with a reverb send. `put` places a mono sound, a little off the grid as a player would. */
class Bus {
  constructor(sec) {
    const n = Math.ceil(sec * SR);
    this.L = new Float32Array(n); this.R = new Float32Array(n);
    this.sL = new Float32Array(n); this.sR = new Float32Array(n);
  }
  put(b, t, { g = 1, pan = 0, rev = 0.25, loose = true } = {}) {
    if (loose) { t += (rand() - 0.5) * 0.014; g *= 1 + (rand() - 0.5) * 0.14; }
    const s = Math.floor(t * SR);
    const a = ((pan + 1) * Math.PI) / 4;
    const gl = Math.cos(a) * g * Math.SQRT2, gr = Math.sin(a) * g * Math.SQRT2;
    for (let i = 0; i < b.length && s + i < this.L.length; i++) {
      if (s + i < 0) continue;
      const v = b[i];
      this.L[s + i] += v * gl; this.R[s + i] += v * gr;
      this.sL[s + i] += v * gl * rev; this.sR[s + i] += v * gr * rev;
    }
  }
  /** Adds the room: reverb at `wet` of the dry level, and a high-pass. Returns [L, R]. */
  wet({ wet = 0.35, room = 0.8, damp = 0.45, hp = 40 } = {}) {
    const rL = reverb(this.sL, 0, { room, damp }), rR = reverb(this.sR, 23, { room, damp });
    const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length) || 1e-9;
    const dry = rms(this.L);
    const k = dry > 1e-7 ? (wet * dry) / rms(rL) : 0;
    const L = new Float32Array(this.L.length), R = new Float32Array(this.R.length);
    for (let i = 0; i < L.length; i++) { L[i] = this.L[i] + rL[i] * k; R[i] = this.R[i] + rR[i] * k; }
    return [filter(L, "hp", hp), filter(R, "hp", hp)];
  }
}

/** Plays a melody of [midi, beats, ornament] on an instrument. A phrase swells toward its middle and falls away. */
function melody(bus, notes, t0, beat, play, base) {
  let t = t0;
  const total = notes.reduce((s, n) => s + n[1], 0);
  let pos = 0;
  for (const [note, beats, orn] of notes) {
    const dur = beats * beat;
    const opts = { ...base, g: (base.g ?? 1) * (0.84 + 0.26 * Math.sin(Math.PI * Math.min(1, (pos + beats / 2) / total))) };
    pos += beats;
    if (note != null) {
      if (orn === "cut") { bus.put(play(hz(note + 2), 0.045), t, { ...opts, g: opts.g * 0.7 }); bus.put(play(hz(note), dur * 0.92 - 0.045), t + 0.045, opts); }
      else bus.put(play(hz(note), dur * 0.92), t, opts);
    }
    t += dur;
  }
  return t;
}

/** A sound made periodic over `loop` seconds: its tail is crossfaded onto its head, then it is tiled `times`. */
function periodic(make, loop, times) {
  // Skip the sound's own fade-in and fade-out, so the crossfade joins two steady stretches.
  const x = 1.5, lead = 1.8;
  const raw = make(lead + loop + x + 1.8);
  const one = new Float32Array(Math.round(loop * SR));
  const nx = Math.round(x * SR), nl = Math.round(lead * SR);
  for (let i = 0; i < one.length; i++) {
    if (i < nx) {
      const f = i / nx;
      one[i] = raw[nl + i] * Math.sin((f * Math.PI) / 2) + raw[nl + one.length + i] * Math.cos((f * Math.PI) / 2);
    } else one[i] = raw[nl + i];
  }
  const out = new Float32Array(one.length * times);
  for (let k = 0; k < times; k++) out.set(one, k * one.length);
  return out;
}

// ---------- Files ----------

const written = [];
function encode(dir, name, L, R) {
  mkdirSync(dir, { recursive: true });
  const wav = join(TMP, `${name}-${written.length}.wav`);
  writeWav(wav, L, R);
  const base = join(dir, name);
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", wav, "-c:a", "libvorbis", "-q:a", "2", `${base}.ogg`]);
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", wav, "-ar", "48000", "-c:a", "aac", "-b:a", "96k", `${base}.m4a`]);
  rmSync(wav);
  written.push(`${dir}/${name}`);
}

const peakOf = (...bs) => bs.reduce((p, b) => b.reduce((q, v) => Math.max(q, Math.abs(v)), p), 0);
const scale = (bs, k) => bs.forEach((b) => { for (let i = 0; i < b.length; i++) b[i] *= k; });
function fadeOut(L, R, sec = 0.3) {
  const n = Math.min(L.length, Math.round(sec * SR));
  for (let i = 0; i < n; i++) { const g = i / n; L[L.length - 1 - i] *= g; R[R.length - 1 - i] *= g; }
}

// ---------- Looping styles ----------

/**
 * Renders a style's stems as seamless loops. `bar(b, put, at)` places bar b's sounds; `continuous` stems are made
 * periodic over the loop. Three loops are rendered and the middle one is kept with `PAD` seconds of its own wrap
 * on each side, so reverb tails cross the seam exactly as they would in a longer piece.
 */
const PAD = 0.25;
function renderLoops(id, style) {
  const { beat, perBar, bars, stems, bar, continuous = {}, room = {}, seed } = style;
  const barLen = beat * perBar, loop = barLen * bars, total = loop * 3 + 1;
  const buses = Object.fromEntries(stems.map((s) => [s, new Bus(total)]));
  for (let b = 0; b < bars * 3; b++) {
    // Each loop must be identical, so every bar's randomness depends only on its place in the loop.
    reseed(seed * 1000 + (b % bars));
    const at = (bt = 0) => b * barLen + bt * beat;
    bar(b % bars, (stem, buf, t, opts) => buses[stem].put(buf, t, opts), at);
  }
  for (const [stem, make] of Object.entries(continuous)) {
    reseed(seed * 7 + stem.length);
    const { buf, g = 1, rev = 0.3 } = make;
    buses[stem].put(periodic(buf, loop, 3), 0, { g, rev, loose: false });
  }
  const s0 = Math.round((loop - PAD) * SR), s1 = Math.round((2 * loop + PAD) * SR);
  const out = {};
  for (const stem of stems) {
    const [L, R] = buses[stem].wet({ ...room, ...(style.stemRoom?.[stem] ?? {}) });
    out[stem] = [L.slice(s0, s1), R.slice(s0, s1)];
  }
  // One scale for the whole style, from all stems together, so their balance holds.
  const mixL = new Float32Array(s1 - s0), mixR = new Float32Array(s1 - s0);
  for (const [L, R] of Object.values(out)) for (let i = 0; i < mixL.length; i++) { mixL[i] += L[i]; mixR[i] += R[i]; }
  const rms = Math.sqrt(mixL.reduce((s, v) => s + v * v, 0) / mixL.length);
  const k = Math.min(0.16 / rms, 0.92 / peakOf(mixL, mixR));
  for (const [stem, [L, R]] of Object.entries(out)) { scale([L, R], k); encode(join(PUBLIC, id), stem, L, R); }
  return { bpm: Math.round((60 / beat) * 1000) / 1000, perBar, bars, pad: PAD, loop };
}

/** Renders one-shot stingers. Each is normalized to the same peak so the mix table alone sets their level. */
function renderStingers(id, stingers, { peak = 0.7, room = {} } = {}) {
  for (const [name, make] of Object.entries(stingers)) {
    reseed(name.length * 31 + name.charCodeAt(0));
    const len = make.len ?? 3;
    const bus = new Bus(len);
    make.play(bus);
    const [L, R] = bus.wet({ wet: 0.3, room: 0.78, ...room, ...(make.room ?? {}) });
    scale([L, R], (make.peak ?? peak) / (peakOf(L, R) || 1));
    fadeOut(L, R, 0.3);
    encode(join(PUBLIC, id), name, L, R);
  }
  return Object.keys(stingers);
}

const CH = {
  Dm: [50, 57, 62, 65, 69, 65], C: [48, 55, 60, 64, 67, 64], G: [43, 50, 55, 59, 62, 59], Am: [45, 52, 57, 60, 64, 60],
};

// ---------- Lantern: a keeper alone at night (D Dorian, 3/4) ----------

function lantern() {
  const beat = 60 / 66, e = beat / 2;
  const HARM = ["Dm", "C", "G", "Dm", "Dm", "C", "Am", "Dm"];
  const THEME = [
    [[74, 1], [81, 1, "cut"], [79, 1]], [[77, 1.5], [76, 0.5], [74, 1]], [[79, 1], [83, 1], [81, 1, "cut"]], [[74, 3, "cut"]],
    [[74, 1], [77, 1], [81, 1]], [[84, 1.5], [83, 0.5], [81, 1]], [[79, 1], [77, 1], [76, 1]], [[74, 3]],
  ];
  const COUNTER = [65, 64, 62, 65, 65, 64, 64, 62];
  const spec = renderLoops("lantern", {
    seed: 11, beat, perBar: 3, bars: 8,
    stems: ["drone", "wind", "harp", "bell", "theme", "counter", "heart", "drum"],
    room: { wet: 0.42, room: 0.84 },
    bar(b, put, at) {
      CH[HARM[b]].forEach((n, k) => put("harp", F.harp(hz(n), 1.6, 0.8), at(k / 2), { g: 0.42, pan: -0.35 + k * 0.12, rev: 0.4 }));
      if (b === 1 || b === 5) MOTIF.forEach((d, k) => put("bell", F.bell(hz(degree(74, "dorian", d)), { glass: true }), at(k * 0.75), { g: 0.34, pan: 0.25, rev: 0.6 }));
      if (b === 3 || b === 7) put("bell", F.bell(hz(86), { glass: true, vel: 0.6 }), at(1), { g: 0.2, pan: -0.2, rev: 0.7 });
      melody({ put: (buf, t, o) => put("theme", buf, t, o) }, THEME[b], at(0), beat, (f, d) => F.whistle(f, d), { g: 0.42, pan: 0.1, rev: 0.35 });
      put("counter", F.whistle(hz(COUNTER[b]), 3 * beat * 0.95, { low: true, vel: 0.85 }), at(0), { g: 0.5, pan: -0.25, rev: 0.4 });
      put("heart", heartbeat(), at(0), { g: 0.9, rev: 0.1 });
      put("heart", F.harp(hz(38), 2.2, 0.5), at(1.5), { g: 0.3 });
      put("drum", F.frame(true, 0.8), at(0), { g: 0.7, rev: 0.25 });
      put("drum", F.frame(false, 0.6), at(2), { g: 0.4, rev: 0.25 });
    },
    continuous: {
      drone: { buf: (s) => F.drone([38, 45], s - 0.5), g: 0.42 },
      wind: { buf: (s) => F.wind(s, { lo: 280, hi: 850 }), g: 0.5, rev: 0.4 },
    },
  });
  const stingers = renderStingers("lantern", {
    refuse: { len: 2, play: (b) => { b.put(F.harp(hz(69), 0.6, 0.8), 0.02, { g: 0.7 }); b.put(F.harp(hz(65), 1.2, 0.7), 0.24, { g: 0.7 }); b.put(F.harp(hz(38), 1.5, 0.5), 0.24, { g: 0.4 }); } },
    miss: { len: 2, play: (b) => b.put(F.gutter(hz(74)), 0.02, { g: 0.8 }) },
    lit: { len: 3.6, play: (b) => { b.put(F.match(), 0.02, { g: 0.8 }); MOTIF.forEach((d, k) => b.put(F.bell(hz(degree(86, "dorian", d)), { glass: true }), 0.45 + k * 0.3, { g: 0.45, pan: -0.2 + k * 0.13, rev: 0.5 })); } },
    handoff: { len: 3, play: (b) => [62, 69, 67, 65, 74, 81].forEach((n, k) => b.put(F.harp(hz(n), 1.4, 0.7), 0.02 + k * 0.16, { g: 0.55, pan: -0.4 + k * 0.16, rev: 0.4 })) },
    bank: { len: 2.6, play: (b) => { b.put(F.coins(7), 0.02, { g: 0.8 }); [50, 57, 62, 65].forEach((n, k) => b.put(F.harp(hz(n), 1.6), 0.3 + k * 0.05, { g: 0.45, rev: 0.4 })); } },
    turn: { len: 3, peak: 0.6, play: (b) => { b.put(F.bell(hz(74)), 0.02, { g: 0.7, rev: 0.3 }); b.put(F.bell(hz(86), { vel: 0.4 }), 0.25, { g: 0.3, rev: 0.4 }); } },
    accepted: { len: 2.4, play: (b) => [62, 65, 69, 74].forEach((n, k) => b.put(F.harp(hz(n), 1.4), 0.02 + k * 0.1, { g: 0.6, pan: -0.3 + k * 0.2 })) },
    win: { len: 5, play: (b) => {
      [38, 50, 57, 62, 65, 69, 74].forEach((n, k) => b.put(F.harp(hz(n), 3), 0.02 + k * 0.07, { g: 0.45, pan: -0.4 + k * 0.12, rev: 0.5 }));
      b.put(F.bell(hz(86), { glass: true, ring: 1.4 }), 0.05, { g: 0.4, rev: 0.7 });
      melody(b, [[69, 0.5], [76, 0.5], [74, 3, "cut"]], 0.5, 0.55, (f, d) => F.whistle(f, d), { g: 0.5, rev: 0.4 });
    } },
    fail: { len: 4, play: (b) => { b.put(F.bell(hz(62), { vel: 0.7, ring: 0.6 }), 0.02, { g: 0.6 }); b.put(F.bell(hz(60), { vel: 0.5, ring: 0.6 }), 0.7, { g: 0.5 }); b.put(F.harp(hz(38), 2.5, 0.5), 0.7, { g: 0.5 }); b.put(F.wind(3, { lo: 200, hi: 500 }), 0.2, { g: 0.5 }); } },
  });
  return { ...spec, stems: ["drone", "wind", "harp", "bell", "theme", "counter", "heart", "drum"], stingers };
}

// ---------- Duel: a hall before a contest (A Aeolian, 4/4) ----------

function duel() {
  const beat = 60 / 84;
  const ROOTS = [45, 43, 41, 43, 45, 41, 43, 45];
  const DAWN = { 0: [[69, 1], [76, 1, "cut"], [74, 1], [72, 1]], 2: [[72, 0.5], [74, 0.5], [76, 1], [79, 1, "cut"], [76, 1]], 4: [[76, 1], [74, 0.5], [72, 0.5], [69, 1], [72, 1]], 6: [[74, 1], [71, 1], [74, 1], [76, 1]] };
  const DUSK = { 1: [[59, 1], [60, 0.5], [59, 0.5], [55, 2]], 3: [[62, 1], [60, 1], [59, 1], [55, 1]], 5: [[57, 1], [60, 1], [57, 1], [53, 1]], 7: [[52, 1], [55, 1], [57, 2]] };
  const stems = ["drone", "hall", "drum", "tabor", "harp", "dawn", "dusk", "tension"];
  const spec = renderLoops("duel", {
    seed: 23, beat, perBar: 4, bars: 8, stems,
    room: { wet: 0.38, room: 0.86 },
    bar(b, put, at) {
      [[1, 0], [0, 1], [0, 1.5], [1, 2], [0, 3]].forEach(([low, bt]) => put("drum", F.frame(!!low, low ? 1 : 0.7), at(bt), { g: low ? 0.9 : 0.55, rev: 0.25 }));
      for (const bt of [1, 3]) put("tabor", F.tabor(0.6), at(bt), { g: 0.35, pan: 0.3, rev: 0.2 });
      put("harp", F.harp(hz(ROOTS[b]), 4 * beat), at(0), { g: 0.5, rev: 0.3 });
      put("harp", F.harp(hz(ROOTS[b] + 12), 2 * beat, 0.7), at(2), { g: 0.32, rev: 0.3 });
      if (DAWN[b]) melody({ put: (buf, t, o) => put("dawn", buf, t, o) }, DAWN[b], at(0), beat, (f, d) => F.whistle(f, d), { g: 0.44, pan: -0.35 });
      if (DUSK[b]) melody({ put: (buf, t, o) => put("dusk", buf, t, o) }, DUSK[b], at(0), beat, (f, d) => F.whistle(f, d, { low: true }), { g: 0.64, pan: 0.35 });
      for (let k = 0; k < 8; k++) put("tension", F.tabor(k % 2 ? 0.55 : 0.9), at(k / 2), { g: 0.4, pan: 0.2 });
    },
    continuous: {
      drone: { buf: (s) => F.drone([45, 52], s - 0.5), g: 0.32 },
      hall: { buf: (s) => F.murmur(s), g: 0.8, rev: 0.4 },
      tension: { buf: (s) => F.drone([52, 59], s - 0.5, { bright: 1.3 }), g: 0.3 },
    },
  });
  const cadence = (low) => (b) => {
    const s = low ? -12 : 0;
    [[1, 0], [1, 0.5], [1, 1.2]].forEach(([, t]) => b.put(F.frame(true), t, { g: 0.8 }));
    [45, 52, 57, 61].forEach((n, k) => b.put(F.harp(hz(n), 2.5), 1.2 + k * 0.05, { g: 0.45, rev: 0.4 }));
    melody(b, [[76 + s, 0.5], [79 + s, 0.5], [81 + s, 1, "cut"], [76 + s, 0.5], [74 + s, 0.5], [69 + s, 2.5, "cut"]], 0.02, 0.36, (f, d) => F.whistle(f, d, { low }), { g: low ? 0.6 : 0.45, rev: 0.35 });
  };
  const stingers = renderStingers("duel", {
    refuse: { len: 2, play: (b) => { b.put(F.harp(hz(64), 0.6, 0.8), 0.02, { g: 0.7 }); b.put(F.harp(hz(60), 1.2, 0.7), 0.24, { g: 0.7 }); b.put(F.harp(hz(45), 1.5, 0.5), 0.24, { g: 0.4 }); } },
    turn: { len: 3, peak: 0.6, play: (b) => { b.put(F.bell(hz(69)), 0.02, { g: 0.7, rev: 0.3 }); b.put(F.bell(hz(81), { vel: 0.4 }), 0.25, { g: 0.3 }); } },
    accepted: { len: 2.4, play: (b) => [57, 60, 64, 69].forEach((n, k) => b.put(F.harp(hz(n), 1.4), 0.02 + k * 0.1, { g: 0.6, pan: -0.3 + k * 0.2 })) },
    check: { len: 2.4, play: (b) => { b.put(F.frame(true), 0.02, { g: 1 }); b.put(F.whistle(hz(76), 1.3, { vel: 0.9 }), 0.06, { g: 0.45 }); b.put(F.tabor(), 0.02, { g: 0.4 }); } },
    promote: { len: 2.4, play: (b) => melody(b, [[69, 0.3], [74, 0.3], [79, 0.3], [81, 1.6, "cut"]], 0.02, 0.5, (f, d) => F.whistle(f, d), { g: 0.5, rev: 0.35 }) },
    "win-a": { len: 4.5, play: cadence(false) },
    "win-b": { len: 4.5, play: cadence(true) },
    draw: { len: 4, play: (b) => { [33, 40, 45].forEach((n, k) => b.put(F.harp(hz(n), 3), 0.02 + k * 0.08, { g: 0.5 })); b.put(F.whistle(hz(76), 2.4), 0.3, { g: 0.4, pan: -0.3 }); b.put(F.whistle(hz(57), 2.4, { low: true }), 0.3, { g: 0.6, pan: 0.3 }); } },
    fail: { len: 3.5, play: (b) => { b.put(F.frame(true, 0.7), 0.02, { g: 0.7 }); [57, 55, 53, 52].forEach((n, k) => b.put(F.harp(hz(n), 1, 0.6), 0.3 + k * 0.35, { g: 0.5 })); } },
  });
  return { ...spec, stems, stingers };
}

// ---------- Orchard: a work song through the year (G Mixolydian, 6/8) ----------

function orchard() {
  const e = 0.2;
  const CHO = { G: [43, 50, 55, 59, 62], F: [41, 48, 53, 57, 60], C: [48, 55, 60, 64, 67] };
  const SONG = ["G", "G", "F", "G", "G", "C", "F", "G"];
  const TUNE = [
    [[74, 2], [71, 1], [67, 2], [71, 1]], [[74, 1], [76, 1], [74, 1], [71, 2], [69, 1]],
    [[72, 2], [69, 1], [65, 2], [69, 1]], [[67, 2], [74, 1, "cut"], [72, 2], [71, 1]],
    [[74, 2], [79, 1, "cut"], [77, 2], [74, 1]], [[76, 2], [79, 1], [76, 1], [74, 1], [72, 1]],
    [[77, 2], [72, 1], [69, 2], [72, 1]], [[71, 2], [69, 1], [67, 3, "cut"]],
  ];
  const stems = ["lute", "birds", "drum", "claps", "whistle", "harp", "drone", "wind"];
  const spec = renderLoops("orchard", {
    seed: 37, beat: e, perBar: 6, bars: 16, stems,
    room: { wet: 0.32 },
    bar(b, put, at) {
      const c = CHO[SONG[b % 8]];
      [[0, 0], [2, 1], [3, 2], [1, 3], [3, 4], [4, 5]].forEach(([i, k]) => put("lute", F.lute(hz(c[i]), 0.35, k === 0 ? 1 : 0.7), at(k), { g: 0.6, pan: -0.25, rev: 0.25 }));
      put("harp", F.harp(hz(c[0] + 12), 6 * e), at(0), { g: 0.38, rev: 0.4 });
      [[1, 0], [0, 1], [0, 2], [1, 3], [0, 4], [0, 5]].forEach(([low, k]) => put("drum", F.frame(!!low, low ? 0.9 : 0.6), at(k), { g: low ? 0.75 : 0.42, pan: 0.15, rev: 0.2 }));
      put("claps", clap(), at(3), { g: 0.24, pan: 0.4, rev: 0.3 });
      const row = TUNE[b % 8].map(([n, d, o], j) => [n, d, b >= 8 && j === 0 ? "cut" : o]);
      melody({ put: (buf, t, o) => put("whistle", buf, t, o) }, row, at(0), e, (f, d) => F.whistle(f, d), { g: 0.42, pan: 0.1, rev: 0.25 });
      if (rand() < 0.7) put("birds", F.bird(b), at(rand() * 5), { g: 0.3, pan: rand() < 0.5 ? 0.6 : -0.6, rev: 0.5 });
    },
    continuous: {
      drone: { buf: (s) => F.drone([43, 50], s - 0.5, { bright: 0.7 }), g: 0.36 },
      wind: { buf: (s) => F.wind(s, { lo: 250, hi: 650 }), g: 0.4 },
    },
  });
  const plant = (notes, extra) => ({ len: 2.4, play: (b) => {
    b.put(F.spade(), 0.02, { g: 0.8 });
    notes.forEach((n, k) => b.put(F.lute(hz(n), 0.45), 0.4 + k * 0.13, { g: 0.6, pan: -0.2 + k * 0.15 }));
    extra?.(b);
  } });
  const stingers = renderStingers("orchard", {
    refuse: { len: 2, play: (b) => { b.put(F.harp(hz(62), 0.6, 0.8), 0.02, { g: 0.7 }); b.put(F.harp(hz(59), 1.2, 0.7), 0.24, { g: 0.7 }); b.put(F.harp(hz(43), 1.5, 0.5), 0.24, { g: 0.4 }); } },
    turn: { len: 3, peak: 0.6, play: (b) => { b.put(F.bell(hz(67)), 0.02, { g: 0.7, rev: 0.3 }); b.put(F.bell(hz(79), { vel: 0.4 }), 0.25, { g: 0.3 }); } },
    accepted: { len: 2.4, play: (b) => [55, 59, 62, 67].forEach((n, k) => b.put(F.lute(hz(n), 0.8), 0.02 + k * 0.1, { g: 0.7, pan: -0.3 + k * 0.2 })) },
    "plant-apple": plant([67, 71, 74]),
    "plant-cherry": plant([71, 74, 79, 74]),
    "plant-pine": plant([43, 50, 55]),
    "plant-hive": plant([67, 69], (b) => { for (let k = 0; k < 10; k++) b.put(F.whistle(hz(k % 2 ? 69 : 67), 0.06, { low: true, vib: false }), 0.75 + k * 0.065, { g: 0.35 }); }),
    season: { len: 2.6, play: (b) => { b.put(F.frame(true), 0.02, { g: 0.9 }); [55, 62].forEach((n, k) => b.put(F.harp(hz(n), 1.6), 0.05 + k * 0.08, { g: 0.45 })); } },
    frost: { len: 3, play: (b) => b.put(F.frost(79), 0.02, { g: 0.8 }) },
    harvest: { len: 5, play: (b) => {
      b.put(F.frame(true), 0.02, { g: 0.8 });
      [55, 59, 62, 67, 71, 74, 79, 83].forEach((n, k) => b.put(F.lute(hz(n), 0.5), 0.2 + k * 0.13, { g: 0.55 }));
      [43, 55, 59, 62, 67].forEach((n, k) => b.put(F.harp(hz(n), 3), 1.3 + k * 0.05, { g: 0.45, rev: 0.4 }));
      melody(b, [[74, 0.5], [79, 2.5, "cut"]], 1.3, 0.5, (f, d) => F.whistle(f, d), { g: 0.45 });
    } },
    fail: { len: 4, play: (b) => [62, 60, 59, 57, 55].forEach((n, k) => b.put(F.lute(hz(n), 0.9, 0.7), 0.02 + k * 0.4, { g: 0.6 })) },
  });
  return { ...spec, stems, stingers };
}

// ---------- The main page: "Once upon a time" and the storyteller's bed ----------

function hub() {
  const HUBCH = {
    Dm: { root: 38, mid: [57, 62, 65] }, C: { root: 36, mid: [55, 60, 64] }, Am: { root: 45, mid: [57, 60, 64] },
    F: { root: 41, mid: [57, 60, 65] }, G: { root: 43, mid: [55, 59, 62] }, D: { root: 38, mid: [57, 62, 66] },
  };
  const beat = 60 / 72, bar = beat * 3;
  // The bed: harp turning over a soft drone, the motif on the music box now and then.
  const BED = ["Dm", "C", "G", "Dm", "Dm", "C", "Am", "Dm"];
  const spec = renderLoops("hub", {
    seed: 41, beat, perBar: 3, bars: 8, stems: ["bed", "drone"],
    room: { wet: 0.45, room: 0.86, damp: 0.42 },
    bar(b, put, at) {
      const ch = HUBCH[BED[b]];
      [ch.root + 12, ch.mid[0], ch.mid[1], ch.mid[2], ch.mid[1], ch.mid[0]].forEach((n, j) => put("bed", F.harp(hz(n), 1.4, 0.55), at(j / 2), { g: 0.32, pan: -0.3 + j * 0.1, rev: 0.5 }));
      if (b === 1 || b === 5) MOTIF.forEach((d, j) => put("bed", F.musicBox(hz(degree(86, "dorian", d)), 0.6), at(j), { g: 0.3, pan: 0.3, rev: 0.6 }));
    },
    continuous: { drone: { buf: (s) => F.drone([38, 45], s - 0.5, { bright: 0.55 }), g: 0.3 } },
  });

  // The opening, played once a visit: a music box alone, a harp sweeps the curtain open, the tale's theme, then the
  // whole company swells and lands on a warm D major.
  reseed(6);
  const THEME = [
    [[74, 1], [81, 1], [79, 1]], [[77, 2], [76, 1]], [[74, 1], [76, 1], [77, 1]], [[69, 3]],
    [[74, 1], [81, 1], [83, 1]], [[84, 2], [81, 1]], [[79, 1], [77, 1], [76, 1]], [[74, 3]],
  ];
  const HARM = ["Dm", "C", "Dm", "Am", "Dm", "F", "C", "Dm"];
  const m = new Bus(70);
  let t = 0.3;
  m.put(F.wind(14, { lo: 300, hi: 800, gust: 0.08 }), 0, { g: 0.22, rev: 0.4 });
  [0.98, 0.98, 1, 1.04].forEach((stretch, k) => {
    for (const [n, beats] of THEME[k]) { m.put(F.musicBox(hz(n + 12), 0.8), t, { g: 0.28, pan: 0.15, rev: 0.55 }); t += beats * stretch; }
  });
  t += 0.5;
  for (let d = 0; d <= 14; d++) m.put(F.harp(hz(degree(50, "dorian", d)), 2.2, 0.5 + d / 30), t + d * 0.075, { g: 0.42, pan: -0.5 + d / 14, rev: 0.55 });
  m.put(F.timpani(hz(38), 0.45), t + 0.05, { g: 0.5 });
  t += 15 * 0.075 + 0.35;
  const waltz = (b0, names, g = 0.5) => names.forEach((c, k) => {
    const at = b0 + k * bar;
    m.put(F.harp(hz(HUBCH[c].root), bar, 0.9), at, { g: g * 1.1, pan: -0.2, rev: 0.4 });
    for (const bt of [1, 2]) HUBCH[c].mid.forEach((n, j) => m.put(F.harp(hz(n), beat * 0.9, 0.55), at + bt * beat + j * 0.012, { g: g * 0.45, pan: 0.1 + j * 0.1, rev: 0.4 }));
  });
  const bStart = t;
  waltz(bStart, HARM);
  HARM.forEach((c, k) => { if (k >= 2) m.put(F.strings([HUBCH[c].root + 12, ...HUBCH[c].mid], bar * 0.98, { attack: 1.1 }), bStart + k * bar, { g: 0.2 + k * 0.02, rev: 0.6, loose: false }); });
  THEME.forEach((row, k) => melody(m, row.map(([n, b], j) => [n, b, j === 0 && k % 2 === 0 ? "cut" : undefined]), bStart + k * bar, beat, (f, d) => F.whistle(f, d), { g: 0.42, pan: 0.05, rev: 0.4 }));
  const cStart = bStart + 8 * bar;
  const HARM2 = ["Dm", "C", "Dm", "Am", "Dm", "F", "G", "D"];
  waltz(cStart, HARM2, 0.6);
  HARM2.forEach((c, k) => {
    const ch = HUBCH[c];
    m.put(F.strings([ch.root, ch.root + 12, ch.root + 19, ...ch.mid, ch.mid[2] + 12], k === 7 ? bar * 2.4 : bar * 0.98, { attack: k === 0 ? 0.5 : 0.35, cut: 2800, release: k === 7 ? 2.5 : 1 }), cStart + k * bar, { g: 0.3, rev: 0.6, loose: false });
    m.put(F.timpani(hz(ch.root < 40 ? ch.root + 12 : ch.root), k === 7 ? 1 : 0.65), cStart + k * bar, { g: 0.55, rev: 0.3 });
  });
  for (let k = 0; k < 14; k++) m.put(F.timpani(hz(45), 0.15 + k * 0.05), cStart + 6.5 * bar + k * (bar * 1.5 / 14), { g: 0.4, rev: 0.3 });
  THEME.slice(0, 7).concat([[[78, 3]]]).forEach((row, k) => {
    const notes = k === 7 ? [[74, 0.5], [78, 5.5]] : row;
    melody(m, notes, cStart + k * bar, beat, (f, d) => F.whistle(f, d), { g: 0.44, pan: 0.05, rev: 0.4 });
    melody(m, notes.map(([n, b]) => [n - 12, b]), cStart + k * bar, beat, (f, d) => F.hornCall(f, d, 0.8), { g: 0.16, pan: -0.15, rev: 0.5 });
  });
  const end = cStart + 7 * bar;
  [38, 50, 57, 62, 66, 69, 74, 78].forEach((n, k) => m.put(F.harp(hz(n), 3.5), end + k * 0.07, { g: 0.42, pan: -0.4 + k * 0.1, rev: 0.6 }));
  m.put(F.bell(hz(74), { glass: true, ring: 1.6 }), end, { g: 0.35, rev: 0.8 });
  m.put(F.bell(hz(86), { glass: true, ring: 1.4 }), end + 0.4, { g: 0.22, rev: 0.8 });
  const length = end + bar * 2.6;
  let [L, R] = m.wet({ wet: 0.45, room: 0.86, damp: 0.42 });
  const n = Math.ceil(length * SR);
  L = L.slice(0, n); R = R.slice(0, n);
  scale([L, R], 0.9 / peakOf(L, R));
  fadeOut(L, R, 2.5);
  encode(join(PUBLIC, "hub"), "intro", L, R);
  // The bed comes in under the last ring of the opening.
  return { ...spec, stems: ["bed", "drone"], stingers: [], intro: { length: Math.round(length * 1000) / 1000, bedAt: Math.round((end + bar * 1.2) * 1000) / 1000 } };
}

// ---------- Shared sound effects ----------

function effects() {
  const fx = {
    quill: { len: 1, play: (b) => b.put(F.quill(), 0.02, { g: 0.7 }) },
    seal: { len: 1, play: (b) => b.put(F.seal(), 0.02, { g: 0.9 }) },
    tile: { len: 0.4, play: (b) => b.put(F.tile(), 0.01, { g: 0.8, loose: false }) },
    latch: { len: 0.6, play: (b) => b.put(F.latch(), 0.01, { g: 0.8, loose: false }) },
    page: { len: 0.8, play: (b) => b.put(F.page(), 0.02, { g: 0.8 }) },
    coins: { len: 1.2, play: (b) => b.put(F.coins(), 0.02, { g: 0.8 }) },
    lift: { len: 0.4, play: (b) => b.put(F.piece(false), 0.01, { g: 0.9, loose: false }) },
    place: { len: 0.6, play: (b) => b.put(F.piece(true), 0.01, { g: 0.9, loose: false }) },
    steel: { len: 2, play: (b) => b.put(F.steel(), 0.02, { g: 0.7 }) },
    earth: { len: 0.6, play: (b) => b.put(F.earth(), 0.01, { g: 0.9, loose: false }) },
    fair: { len: 2.2, play: (b) => [0, 0.8].forEach((d, k) => b.put(F.bird(k), 0.05 + d, { g: 0.5, pan: k ? 0.5 : -0.5 })) },
    flood: { len: 3, play: (b) => b.put(F.flood(), 0.02, { g: 0.7 }) },
    drought: { len: 3, play: (b) => b.put(F.drought(), 0.02, { g: 0.6 }) },
    door: { len: 2.6, play: (b) => {
      // A heavy wooden door: a slow creak, then the thud of it settling.
      const creak = new Float32Array(Math.round(1.1 * SR));
      let p = 0;
      for (let i = 0; i < creak.length; i++) {
        const t = i / SR;
        const f = 90 + 40 * Math.sin(t * 7) + 25 * Math.sin(t * 23);
        p += f / SR;
        creak[i] = ((p % 1) * 2 - 1) * Math.sin(Math.PI * t / 1.1) * 0.5;
      }
      b.put(filter(filter(creak, "bp", 900, 2), "lp", 2500), 0.02, { g: 0.6 });
      b.put(F.frame(true, 0.8), 1.05, { g: 0.8 });
    } },
  };
  return renderStingers("fx", fx, { peak: 0.6, room: { wet: 0.18, room: 0.6 } });
}

// ---------- Manifest ----------

const parts = { hub, lantern, duel, orchard, effects };
const only = process.argv.slice(2);
const previous = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, "utf8").match(/\/\* data \*\/ (.*) \/\* end \*\//s)?.[1] ?? "{}") : {};
const data = { styles: previous.styles ?? {}, effects: previous.effects ?? [] };
for (const [name, fn] of Object.entries(parts)) {
  if (only.length && !only.includes(name)) continue;
  console.log(`rendering ${name}…`);
  if (name === "effects") data.effects = fn();
  else data.styles[name] = fn();
}
rmSync(TMP, { recursive: true, force: true });
writeFileSync(MANIFEST, `// Generated by sound-src/score.mjs. Do not edit: run \`node sound-src/score.mjs\` to rebuild.
// Each style's stems are \`bars\` bars long, plus \`pad\` seconds of the loop's own wrap at each end.

export type StyleSpec = {
  bpm: number;
  perBar: number;
  bars: number;
  pad: number;
  loop: number;
  stems: readonly string[];
  stingers: readonly string[];
  /** A one-shot opening, played before the loops; the loops come in at \`bedAt\` seconds. */
  intro?: { length: number; bedAt: number };
};

const DATA = /* data */ ${JSON.stringify(data)} /* end */;

export const SCORE_STYLES: Record<string, StyleSpec> = DATA.styles;
export const SCORE_EFFECTS: readonly string[] = DATA.effects;
`);
console.log(`wrote ${written.length} files and ${MANIFEST}`);
