// The Relay Worlds score (plan 32): every world's looping layers, the main page's opening, the stingers in each
// world's key, the fight sounds and the shared sound effects. Everything is synthesized from a seeded random source.
//
//   node sound-src/score.mjs            renders everything into public/audio/score and writes src/sound/manifest.ts
//   node sound-src/score.mjs lantern    renders one style (the manifest keeps the others)
//
// Needs ffmpeg with libvorbis. Each file is written twice: Ogg Vorbis, and AAC .m4a for Safari.
import { mkdirSync, rmSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SR, hz, rand, reseed, filter, reverb, heartbeat, clap, hat, writeWav } from "./dsp.mjs";
import * as F from "./folk.mjs";
import * as B from "./battle.mjs";
import { BAR, LOOP_BARS, themeIntro, themeLoop } from "./theme.mjs";

const ROOT = new URL("..", import.meta.url).pathname;
const PUBLIC = join(ROOT, "public/audio/score");
const MANIFEST = join(ROOT, "src/sound/manifest.ts");
const TMP = join(tmpdir(), `relay-score-${process.pid}`);
mkdirSync(TMP, { recursive: true });

// ---------- The master shape ----------

/** Small speakers play little bass: takes some of the bottom out and lifts the strings, brass and steel. In place. */
function present(side) {
  const low = filter(Float32Array.from(side), "lp", 170);
  const mid = filter(Float32Array.from(side), "bp", 1500, 0.6);
  const top = filter(Float32Array.from(side), "hp", 3500);
  for (let i = 0; i < side.length; i++) side[i] += -0.55 * low[i] + 0.55 * mid[i] + 0.6 * top[i];
  return side;
}

/** Linear up to 0.6, then bent toward 0.93, so the drums can be loud without breaking up. In place. */
function softClip(side) {
  for (let i = 0; i < side.length; i++) {
    const m = Math.abs(side[i]);
    if (m > 0.6) side[i] = Math.sign(side[i]) * (0.6 + 0.33 * Math.tanh((m - 0.6) / 0.33));
  }
  return side;
}

const rmsOf = (...bs) => Math.sqrt(bs.reduce((s, b) => s + b.reduce((q, v) => q + v * v, 0), 0) / bs.reduce((n, b) => n + b.length, 0)) || 1e-9;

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
    if (loose) { t += (rand() - 0.5) * 0.007; g *= 1 + (rand() - 0.5) * 0.14; }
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
  const { beat, perBar, bars, stems, bar, continuous = {}, room = {}, seed, level = 0.16 } = style;
  // A bar is a whole number of samples, so every pass of the loop lands on the same ones.
  const barLen = Math.round(beat * perBar * SR) / SR, loop = barLen * bars, total = loop * 3 + 1;
  const buses = Object.fromEntries(stems.map((s) => [s, new Bus(total)]));
  for (let b = 0; b < bars * 3; b++) {
    // Each loop must be identical, so every bar's randomness depends only on its place in the loop.
    reseed(seed * 1000 + (b % bars));
    const at = (bt = 0) => (Math.round(b * barLen * SR) + Math.round(bt * beat * SR) + 0.5) / SR;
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
    // Shaped before the cut, so the filters carry across the seam like the room does.
    out[stem] = [present(L).slice(s0, s1), present(R).slice(s0, s1)];
  }
  // One scale for the whole style, from all stems together, so their balance holds.
  const mixL = new Float32Array(s1 - s0), mixR = new Float32Array(s1 - s0);
  for (const [L, R] of Object.values(out)) for (let i = 0; i < mixL.length; i++) { mixL[i] += L[i]; mixR[i] += R[i]; }
  const k = level / rmsOf(mixL, mixR);
  for (const [stem, [L, R]] of Object.entries(out)) {
    scale([L, R], k);
    encode(join(PUBLIC, id), stem, softClip(L), softClip(R));
  }
  return { bpm: Math.round((60 * perBar / barLen) * 1000) / 1000, perBar, bars, pad: PAD, loop };
}

/** Renders one-shot stingers. Each is normalized to the same peak so the mix table alone sets their level. */
function renderStingers(id, stingers, { peak = 0.7, room = {} } = {}) {
  for (const [name, make] of Object.entries(stingers)) {
    reseed(name.length * 31 + name.charCodeAt(0));
    const len = make.len ?? 3;
    const bus = new Bus(len);
    make.play(bus);
    const [L, R] = bus.wet({ wet: 0.2, room: 0.76, ...room, ...(make.room ?? {}) });
    present(L); present(R);
    scale([L, R], (make.peak ?? peak) / (peakOf(L, R) || 1));
    fadeOut(L, R, 0.3);
    encode(join(PUBLIC, id), name, L, R);
  }
  return Object.keys(stingers);
}


// ---------- Shared phrases ----------

/** Plays one bar of [midi, beats] notes. */
function phrase(notes, t0, beat, play) {
  let t = t0;
  for (const [note, beats] of notes) {
    if (note != null) play(note, beats * beat, t);
    t += beats * beat;
  }
}

/** Great-drum strikes at the given times. */
const strikes = (b, times, { f = 54, g = 0.9, rev = 0.2 } = {}) => times.forEach((t) => b.put(B.warDrum(1, f), 0.02 + t, { g, rev }));
/** A roll on the toms that climbs into whatever comes next. */
const roll = (b, t, len, n = 9) => { for (let k = 0; k < n; k++) b.put(B.tom(92 + k * 6, 0.35 + (0.65 * k) / n), t + (k * len) / n, { g: 0.6, pan: -0.35 + (0.7 * k) / n }); };
/** A brass line, each note doubled at the octave. */
const fanfare = (b, notes, t0, g = 0.5) => phrase(notes, t0, 1, (n, d, t) => b.put(B.brass([n - 12, n, n + 7], d * 0.9, { vel: 1, open: 3400 }), t, { g, rev: 0.35 }));
/** Two dull brass notes falling: the chain said no. */
const refused = { len: 2, play: (b) => {
  b.put(B.warDrum(0.8, 60), 0.02, { g: 0.7 });
  b.put(B.brass([52, 58], 0.16, { vel: 0.8, open: 1700 }), 0.02, { g: 0.55 });
  b.put(B.brass([46, 52], 0.5, { vel: 0.8, open: 1300 }), 0.24, { g: 0.55 });
  b.put(B.tom(70, 0.9), 0.24, { g: 0.7 });
} };
/** Your turn: two drum strikes and a high note that carries from another tab. */
const turnCall = (midi) => ({ len: 2.4, peak: 0.7, play: (b) => {
  strikes(b, [0, 0.16], { f: 66, g: 0.8 });
  b.put(F.bell(hz(midi + 12)), 0.18, { g: 0.7, rev: 0.3 });
  b.put(B.brass([midi - 12, midi], 0.5, { vel: 0.8 }), 0.18, { g: 0.35, rev: 0.3 });
} });
/** A partner joins: a horn call over a drum roll. */
const joined = (midi) => ({ len: 3, play: (b) => {
  roll(b, 0.02, 0.34, 6);
  strikes(b, [0.36]);
  b.put(B.warHorn(midi, 0.28, 0.9), 0.36, { g: 0.55, rev: 0.4 });
  b.put(B.warHorn(midi + 7, 1.1, 1), 0.7, { g: 0.55, rev: 0.4 });
} });

// ---------- Lantern: the descent (D Dorian, 4/4, 112) ----------

function lantern() {
  const beat = 60 / 112, e = beat / 2;
  const ROOTS = [38, 38, 36, 38, 34, 36, 38, 33];
  const FIG = [0, 12, 7, 12, 3, 12, 7, 10];
  const TUNE = [
    [[74, 0.75], [81, 0.25], [79, 0.5], [77, 0.5], [76, 1], [74, 1]], [[72, 0.75], [76, 0.25], [79, 1], [74, 2]],
    [[74, 0.75], [77, 0.25], [81, 0.5], [84, 0.5], [82, 1], [81, 1]], [[79, 0.75], [77, 0.25], [76, 0.5], [79, 0.5], [74, 2]],
    [[74, 0.75], [81, 0.25], [79, 0.5], [77, 0.5], [76, 1], [74, 1]], [[72, 0.75], [76, 0.25], [79, 1], [84, 2]],
    [[81, 1.5], [84, 0.5], [86, 1], [84, 1]], [[81, 1], [79, 0.5], [76, 0.5], [74, 2]],
  ];
  const stems = ["drone", "wind", "pulse", "steps", "clock", "toms", "heart", "bell", "theme", "horns"];
  const spec = renderLoops("lantern", {
    seed: 11, beat, perBar: 4, bars: 8, stems,
    room: { wet: 0.24, room: 0.78 },
    bar(b, put, at) {
      const k8 = (k) => at(k / 2);
      FIG.forEach((iv, k) => put("pulse", B.spiccato(ROOTS[b] + iv, k % 4 ? 0.55 : 0.9), k8(k), { g: 0.36, pan: -0.25 }));
      // Footsteps on the stair, and a clock that does not stop.
      put("steps", B.warDrum(0.75, 66), k8(0), { g: 0.6, rev: 0.25 });
      put("steps", B.warDrum(0.55, 66), k8(3), { g: 0.5, rev: 0.25 });
      for (let k = 0; k < 8; k++) put("clock", B.rimClick(k % 2 ? 0.35 : 0.6), k8(k), { g: 0.2, pan: 0.45, rev: 0.2, loose: false });
      put("toms", B.tom(92, 0.8), k8(4), { g: 0.55, pan: 0.2 });
      put("toms", B.tom(130, 0.6), k8(7), { g: 0.4, pan: -0.2 });
      put("toms", B.warDrum(0.8, 58), k8(5), { g: 0.55 });
      for (const bt of [0, 2]) put("heart", heartbeat(), at(bt), { g: 1, rev: 0.1 });
      if (b % 4 === 3) [74, 81, 79, 78].forEach((n, k) => put("bell", F.bell(hz(n + 12), { glass: true }), at(2 + k * 0.5), { g: 0.3, pan: 0.3, rev: 0.5 }));
      phrase(TUNE[b], at(0), beat, (n, d, t) => {
        put("theme", B.gurdy(hz(n), d * 0.9), t, { g: 0.34, pan: 0.15, rev: 0.28 });
        put("horns", B.brass([n - 12], d * 0.9, { vel: 0.8, open: 2000 }), t, { g: 0.3, pan: -0.2, rev: 0.3 });
      });
      if (b % 4 === 0) put("horns", F.timpani(hz(38), 1), at(0), { g: 0.65, rev: 0.3 });
    },
    continuous: {
      drone: { buf: (s) => F.drone([26, 38], s - 0.5, { bright: 0.8 }), g: 0.25, rev: 0.2 },
      wind: { buf: (s) => F.wind(s, { lo: 280, hi: 850 }), g: 0.45, rev: 0.4 },
    },
  });
  const stingers = renderStingers("lantern", {
    refuse: refused,
    miss: { len: 2, play: (b) => { b.put(F.gutter(hz(74)), 0.02, { g: 0.8 }); b.put(B.warDrum(1, 48), 0.1, { g: 0.7, rev: 0.35 }); } },
    lit: { len: 3.6, play: (b) => {
      b.put(F.match(), 0.02, { g: 0.8 });
      strikes(b, [0.4]);
      MOTIF.forEach((d, k) => b.put(F.bell(hz(degree(86, "dorian", d)), { glass: true }), 0.42 + k * 0.14, { g: 0.45, pan: -0.2 + k * 0.13, rev: 0.5 }));
      b.put(B.brass([50, 57, 62, 66], 1.2, { vel: 0.9, attack: 0.15 }), 0.42, { g: 0.45, rev: 0.4 });
    } },
    handoff: { len: 3, play: (b) => {
      [62, 65, 69, 71, 74, 77, 81].forEach((n, k) => b.put(B.fiddle(hz(n), 0.07), 0.02 + k * 0.075, { g: 0.5, pan: -0.4 + k * 0.13 }));
      strikes(b, [0.56, 0.74]);
      b.put(B.gurdy(hz(86), 0.7), 0.56, { g: 0.35, rev: 0.4 });
    } },
    bank: { len: 2.6, play: (b) => { b.put(F.coins(7), 0.02, { g: 0.8 }); strikes(b, [0.3], { g: 0.7 }); b.put(B.brass([50, 57, 62, 66], 0.8, { vel: 0.8 }), 0.3, { g: 0.45, rev: 0.4 }); } },
    turn: turnCall(74),
    accepted: joined(50),
    win: { len: 5, play: (b) => {
      roll(b, 0.02, 0.5);
      strikes(b, [0.54, 0.76, 0.98, 1.42]);
      fanfare(b, [[62, 0.22], [62, 0.22], [69, 0.44], [74, 2]], 0.54);
      b.put(F.strings([62, 66, 69, 74, 78], 2.2, { attack: 0.08, release: 0.7, cut: 3400 }), 1.42, { g: 0.35, rev: 0.5, loose: false });
      b.put(F.bell(hz(86), { glass: true, ring: 1.4 }), 1.45, { g: 0.4, rev: 0.7 });
    } },
    fail: { len: 4, play: (b) => {
      b.put(B.warDrum(1, 46), 0.02, { g: 1, rev: 0.4 });
      phrase([[62, 0.4], [60, 0.4], [58, 0.4], [57, 1.4]], 0.05, 1, (n, d, t) => b.put(B.brass([n - 12, n], d * 0.9, { vel: 0.7, open: 1500 }), t, { g: 0.45, rev: 0.4 }));
      b.put(B.warDrum(1, 46), 1.25, { g: 0.9, rev: 0.4 });
      b.put(F.wind(3, { lo: 200, hi: 500 }), 0.2, { g: 0.5 });
    } },
  });
  return { ...spec, stems, stingers };
}

// ---------- Duel: two armies (A Aeolian, 4/4, 138) ----------

function duel() {
  const beat = 60 / 138, step = beat / 4;
  const ROOTS = [45, 45, 41, 43, 45, 45, 46, 43];
  // The strings' war figure: sixteenths, leaning on a three-three-two.
  const FIG = [0, 0, 0, 7, 0, 0, 8, 0, 0, 0, 7, 0, 3, 0, 8, 7];
  const ACC = new Set([0, 3, 6, 8, 11, 14]);
  // Four bars of Dawn's call. Dusk answers it two octaves down.
  const CALL = [
    [[69, 1.5], [76, 0.5], [74, 1], [72, 1]], [[74, 1.5], [76, 0.5], [79, 2]],
    [[77, 1.5], [76, 0.5], [72, 1], [77, 1]], [[76, 1], [74, 1], [71, 2]],
  ];
  const stems = ["drum", "march", "strings", "brass", "dawn", "dusk", "tension", "hall"];
  const spec = renderLoops("duel", {
    seed: 23, beat, perBar: 4, bars: 16, stems,
    room: { wet: 0.18, room: 0.74 },
    bar(b, put, at) {
      const s = (n) => at(n / 4);
      const root = ROOTS[b % 8];
      FIG.forEach((iv, n) => {
        const v = ACC.has(n) ? 1 : 0.5;
        put("strings", B.spiccato(root + iv, v), s(n), { g: 0.4, pan: -0.2, rev: 0.12 });
        if (b >= 8 && ACC.has(n)) put("strings", B.spiccato(root + iv + 12, v), s(n), { g: 0.2, pan: 0.3, rev: 0.18 });
      });
      for (const [n, v] of [[0, 1], [3, 0.7], [6, 0.85], [8, 1], [11, 0.7], [14, 0.8]]) put("drum", B.warDrum(v, 58), s(n), { g: 0.8, rev: 0.16 });
      if (b % 4 === 0) put("drum", F.timpani(hz(45), 1), at(0), { g: 0.6 });
      for (const n of [4, 12]) { put("march", B.tom(104), s(n), { g: 0.75, pan: 0.25 }); put("march", B.tom(78), s(n), { g: 0.65, pan: -0.3 }); }
      for (const n of [2, 5, 7, 10, 13, 15]) put("march", B.rimClick(n % 5 ? 0.6 : 0.9), s(n), { g: 0.35, pan: 0.4, rev: 0.1 });
      if (b % 4 === 3) [8, 9, 10, 11, 12, 13, 14, 14.5, 15, 15.5].forEach((n, k) => put("march", B.tom(150 - k * 9, 0.55 + k * 0.05), s(n), { g: 0.7, pan: -0.4 + k * 0.09 }));
      for (const n of b % 2 ? [0, 3, 6, 8, 11, 14] : [0, 6]) put("brass", B.brass([root + 12, root + 19, root + 24], step * 1.5, { vel: 0.9 }), s(n), { g: 0.32, pan: 0.1, rev: 0.24 });
      if (b % 4 === 0) put("brass", B.anvil(0.7), at(0), { g: 0.4, pan: 0.15, rev: 0.3 });
      // Dawn calls in bars 1-4 and 9-12, Dusk in 5-8, and both in 13-16.
      const part = Math.floor(b / 4);
      if (part !== 1) phrase(CALL[b % 4], at(0), beat, (n, d, t) => {
        put("dawn", B.brass(part === 3 ? [n - 12, n] : [n], d * 0.92, { vel: 1, open: 3300 }), t, { g: 0.5, pan: -0.15, rev: 0.3 });
        if (part === 3) put("dawn", B.fiddle(hz(n + 12), d * 0.9), t, { g: 0.2, pan: 0.3, rev: 0.25 });
      });
      if (part === 1 || part === 3) phrase(CALL[b % 4], at(0), beat, (n, d, t) => put("dusk", B.brass([n - 24, n - 17], d * 0.92, { vel: 0.9, open: 1600 }), t, { g: 0.44, pan: 0.2, rev: 0.3 }));
      // Danger: high strings sawing a half step, and a clock.
      for (let n = 0; n < 16; n++) put("tension", B.spiccato(n % 4 < 2 ? 69 : 70, n % 4 ? 0.55 : 0.85), s(n), { g: 0.3, pan: 0.2, rev: 0.2 });
      for (let n = 0; n < 8; n++) put("tension", B.rimClick(n % 2 ? 0.5 : 0.9), s(n * 2), { g: 0.28, pan: -0.4, loose: false });
      for (const bt of [0, 1, 2, 3]) put("tension", heartbeat(), at(bt), { g: 0.8, rev: 0.1 });
    },
    continuous: { hall: { buf: (s) => F.murmur(s), g: 0.8, rev: 0.4 } },
  });
  const victory = (shift, roarGain) => ({ len: 4.5, play: (b) => {
    b.put(B.roar(3.4), 0.02, { g: roarGain, rev: 0.3, loose: false });
    strikes(b, [0, 0.22, 0.44, 1.1], { f: 52 });
    fanfare(b, [[57 + shift, 0.22], [57 + shift, 0.22], [64 + shift, 2.2]], 0.02);
    b.put(B.anvil(0.8), 0.44, { g: 0.4, rev: 0.4 });
  } });
  const stingers = renderStingers("duel", {
    refuse: refused,
    turn: turnCall(69),
    accepted: joined(45),
    check: { len: 2.4, play: (b) => {
      b.put(B.anvil(1), 0.02, { g: 0.7, rev: 0.3 });
      strikes(b, [0], { f: 55 });
      b.put(B.brass([45, 52, 58], 0.5, { vel: 1, open: 3200 }), 0.04, { g: 0.55, rev: 0.3 });
    } },
    promote: { len: 2.4, play: (b) => { fanfare(b, [[57, 0.16], [64, 0.16], [69, 1.2]], 0.02); strikes(b, [0.32]); b.put(B.anvil(0.7), 0.34, { g: 0.4, rev: 0.4 }); } },
    "win-a": victory(0, 0.55),
    "win-b": victory(-5, 0.55),
    draw: { len: 4, play: (b) => { strikes(b, [0, 0.5], { f: 52 }); b.put(B.brass([45, 52, 57, 64], 1.8, { vel: 0.8, attack: 0.12, open: 2000 }), 0.04, { g: 0.55, rev: 0.4 }); } },
    fail: { len: 3.5, play: (b) => {
      strikes(b, [0], { f: 46 });
      phrase([[57, 0.35], [56, 0.35], [55, 0.35], [52, 1.2]], 0.05, 1, (n, d, t) => b.put(B.brass([n - 12, n], d * 0.9, { vel: 0.7, open: 1500 }), t, { g: 0.45, rev: 0.4 }));
    } },
  });
  return { ...spec, stems, stingers };
}

// ---------- Orchard: the harvest dance (G Mixolydian, 6/8) ----------

function orchard() {
  const e = 60 / 128 / 3;
  const CHO = { G: [43, 50, 55, 59, 62], F: [41, 48, 53, 57, 60], C: [48, 55, 60, 64, 67] };
  const SONG = ["G", "G", "F", "G", "G", "C", "F", "G"];
  const TUNE = [
    [[74, 1], [71, 1], [74, 1], [79, 1], [74, 1], [71, 1]], [[74, 1], [76, 1], [74, 1], [71, 1], [69, 1], [67, 1]],
    [[72, 1], [69, 1], [72, 1], [77, 1], [72, 1], [69, 1]], [[67, 1], [71, 1], [74, 1], [79, 2], [74, 1]],
    [[79, 1], [78, 1], [79, 1], [83, 1], [79, 1], [74, 1]], [[76, 1], [79, 1], [84, 1], [79, 1], [76, 1], [72, 1]],
    [[77, 1], [76, 1], [77, 1], [81, 1], [77, 1], [72, 1]], [[74, 1], [71, 1], [69, 1], [67, 3]],
  ];
  const stems = ["lute", "birds", "drum", "claps", "fiddle", "chorus", "drone", "wind"];
  const spec = renderLoops("orchard", {
    seed: 37, beat: e, perBar: 6, bars: 16, stems,
    room: { wet: 0.18 },
    bar(b, put, at) {
      const c = CHO[SONG[b % 8]];
      // The strum: down on the beats, up between them.
      for (const [k, v, up] of [[0, 1, false], [2, 0.55, true], [3, 0.85, false], [5, 0.6, true]]) {
        (up ? c.slice(1).reverse() : c.slice(1)).forEach((n, j) => put("lute", F.lute(hz(n + 12), 0.12, v), at(k) + j * 0.007, { g: 0.2, pan: -0.35, rev: 0.12 }));
      }
      put("lute", B.spiccato(c[0], 0.9), at(0), { g: 0.4, pan: -0.1 });
      put("lute", B.spiccato(c[1], 0.7), at(3), { g: 0.34, pan: -0.1 });
      put("drum", B.warDrum(0.8, 72), at(0), { g: 0.62 });
      put("drum", B.tom(112, 0.7), at(3), { g: 0.5 });
      for (let k = 0; k < 6; k++) put("drum", hat(0.09, k % 3 ? 0.018 : 0.04, 6500), at(k), { g: k % 3 ? 0.09 : 0.17, pan: 0.4, rev: 0.08 });
      for (const j of [0, 0.012]) put("claps", clap(), at(3) + j, { g: 0.34, pan: j ? 0.35 : -0.15, rev: 0.2 });
      if (b % 2) for (const k of [2, 5]) put("claps", B.rimClick(0.8), at(k), { g: 0.35, pan: 0.4 });
      phrase(TUNE[b % 8], at(0), e, (n, d, t) => {
        put("fiddle", B.fiddle(hz(n), d * 0.82), t, { g: 0.42, pan: 0.15, rev: 0.2 });
        put("chorus", F.whistle(hz(n + 12), d * 0.8, { vib: false }), t, { g: 0.12, pan: 0.35, rev: 0.2 });
        put("chorus", B.fiddle(hz(n - 12), d * 0.82, 0.9), t, { g: 0.3, pan: -0.15, rev: 0.2 });
      });
      if (rand() < 0.5) put("birds", F.bird(b), at(rand() * 5), { g: 0.3, pan: rand() < 0.5 ? 0.6 : -0.6, rev: 0.5 });
    },
    continuous: {
      drone: { buf: (s) => F.drone([31, 38], s - 0.5, { bright: 0.7 }), g: 0.36 },
      wind: { buf: (s) => F.wind(s, { lo: 250, hi: 650 }), g: 0.4 },
    },
  });
  /** A quick strum with every string a few milliseconds behind the last. */
  const strum = (b, t, notes, g = 0.5) => notes.forEach((n, j) => b.put(F.lute(hz(n), 0.7), t + j * 0.012, { g, pan: -0.3 + j * 0.12 }));
  const stomp = (b, t) => { b.put(B.warDrum(0.9, 72), t, { g: 0.8 }); for (const j of [0, 0.012]) b.put(clap(), t + j, { g: 0.4, pan: j ? 0.3 : -0.2 }); };
  const plant = (notes, extra) => ({ len: 2.4, play: (b) => {
    b.put(F.spade(), 0.02, { g: 0.9 });
    notes.forEach((n, k) => b.put(B.fiddle(hz(n), k === notes.length - 1 ? 0.3 : 0.08), 0.3 + k * 0.09, { g: 0.45, pan: -0.2 + k * 0.15 }));
    extra?.(b);
  } });
  const stingers = renderStingers("orchard", {
    refuse: refused,
    turn: turnCall(67),
    accepted: { len: 2.4, play: (b) => { stomp(b, 0.02); stomp(b, 0.24); strum(b, 0.24, [55, 59, 62, 67, 71]); } },
    "plant-apple": plant([67, 71, 74]),
    "plant-cherry": plant([71, 74, 79, 83]),
    "plant-pine": plant([55, 59, 62]),
    "plant-hive": plant([67, 69], (b) => { for (let k = 0; k < 10; k++) b.put(F.whistle(hz(k % 2 ? 69 : 67), 0.06, { low: true, vib: false }), 0.65 + k * 0.065, { g: 0.35 }); }),
    season: { len: 2.6, play: (b) => { stomp(b, 0.02); strum(b, 0.02, [43, 50, 55, 59, 62]); stomp(b, 0.34); strum(b, 0.34, [48, 55, 60, 64, 67]); } },
    frost: { len: 3, play: (b) => { b.put(B.warDrum(0.8, 50), 0.02, { g: 0.6, rev: 0.4 }); b.put(F.frost(79), 0.02, { g: 0.8 }); } },
    harvest: { len: 5, play: (b) => {
      [0, 0.23, 0.47, 0.94].forEach((t) => stomp(b, 0.02 + t));
      [55, 59, 62, 67, 71, 74, 79, 83].forEach((n, k) => b.put(B.fiddle(hz(n), 0.08), 0.02 + k * 0.11, { g: 0.45, pan: -0.4 + k * 0.1 }));
      b.put(B.roar(2, 0.8), 0.9, { g: 0.35, rev: 0.3, loose: false });
      strum(b, 0.94, [43, 55, 59, 62, 67, 71, 74]);
      b.put(B.fiddle(hz(79), 1.4), 0.94, { g: 0.45, rev: 0.35 });
    } },
    fail: { len: 4, play: (b) => {
      b.put(B.warDrum(1, 50), 0.02, { g: 0.9, rev: 0.3 });
      phrase([[62, 0.34], [60, 0.34], [58, 0.34], [55, 1.4]], 0.05, 1, (n, d, t) => b.put(B.fiddle(hz(n), d * 0.9, 0.8), t, { g: 0.5, rev: 0.35 }));
    } },
  });
  return { ...spec, stems, stingers };
}

// ---------- The main page: the Relay Worlds theme (theme.mjs) ----------

function hub() {
  const { L, R, length: loop } = themeLoop();
  const s0 = Math.round((loop - PAD) * SR), s1 = Math.round((2 * loop + PAD) * SR);
  const bed = [L.slice(s0, s1), R.slice(s0, s1)];
  // The intro takes the loop's own scale, so the song carries on without a step in level.
  const k = 0.14 / rmsOf(...bed);
  const finish = (sides) => { scale(sides, k); sides.forEach(softClip); scale(sides, 0.9); return sides; };   // headroom for the encoder
  encode(join(PUBLIC, "hub"), "bed", ...finish(bed));
  const intro = themeIntro();
  const [iL, iR] = finish([intro.L, intro.R]);
  fadeOut(iL, iR, 0.5);
  encode(join(PUBLIC, "hub"), "intro", iL, iR);
  return {
    bpm: Math.round((240 / BAR) * 1000) / 1000, perBar: 4, bars: LOOP_BARS, pad: PAD, loop,
    stems: ["bed"], stingers: [],
    intro: { length: Math.round((iL.length / SR) * 1000) / 1000, bedAt: Math.round(intro.bedAt * 1000) / 1000 },
  };
}

// ---------- The fight sounds ----------

/** One file per beat of a capture (src/duel/fight.ts), with the peak that sets it against the others. */
function fights() {
  const kinds = ["p", "n", "b", "r", "q", "k"];
  const quiet = { wet: 0.1, room: 0.6 };
  const one = (peak, parts) => ({ len: 1.8, peak, room: quiet, play: (b) => { for (const [t, sound, g, pan = 0] of parts()) b.put(sound, 0.005 + t, { g, pan, loose: false, rev: 0.12 }); } });
  const beat = (attacker, victim, name) => () => B.captureBeats(attacker, victim, true)[name];
  const out = {
    "fight-charge": one(0.4, beat("p", "p", "approach")),
    "fight-gallop": one(0.5, beat("n", "p", "approach")),
    "fight-strike": one(0.75, beat("p", "p", "strike")),
    "fight-strike-stone": one(0.75, beat("p", "r", "strike")),
    "fight-upset": one(0.65, beat("p", "q", "upset")),
    "fight-fall": one(0.6, beat("p", "p", "fall")),
  };
  for (const a of kinds) {
    out[`fight-answer-${a}`] = one(a === "n" || a === "q" ? 0.5 : 0.75, beat(a, "p", "answer"));
    out[`fight-finish-${a}`] = one(0.92, beat(a, "p", "finish"));
  }
  return out;
}

/** Quick moves, with battle animations off: a piece slides on its felt and knocks down as it lands (fight.ts slides in 170 ms). */
function board() {
  const dry = { wet: 0.06, room: 0.5 };
  return {
    "chess-move": { len: 0.6, peak: 0.5, room: dry, play: (b) => {
      b.put(B.feltSlide(0.12), 0.005, { g: 0.6, loose: false, rev: 0.05 });
      b.put(B.woodKnock(1), 0.115, { g: 1, loose: false, rev: 0.08 });
    } },
    // The taken piece is knocked aside as the taker lands: two pieces clack, and the loser skids off.
    "chess-capture": { len: 0.7, peak: 0.6, room: dry, play: (b) => {
      b.put(B.feltSlide(0.1), 0.005, { g: 0.6, loose: false, rev: 0.05 });
      b.put(B.woodKnock(1, { bright: 1.5 }), 0.1, { g: 1, loose: false, rev: 0.08 });
      b.put(B.woodKnock(0.8, { bright: 1.8, low: 1.35 }), 0.106, { g: 0.7, pan: 0.2, loose: false, rev: 0.08 });
      b.put(B.feltSlide(0.09, 0.8), 0.13, { g: 0.5, pan: 0.3, loose: false, rev: 0.05 });
    } },
    // The king and the rook land a moment apart.
    "chess-castle": { len: 0.7, peak: 0.55, room: dry, play: (b) => {
      b.put(B.feltSlide(0.14), 0.005, { g: 0.6, loose: false, rev: 0.05 });
      b.put(B.woodKnock(1), 0.115, { g: 1, pan: -0.15, loose: false, rev: 0.08 });
      b.put(B.woodKnock(0.9, { bright: 0.8, low: 0.9 }), 0.175, { g: 0.85, pan: 0.15, loose: false, rev: 0.08 });
    } },
  };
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
    ...fights(),
    ...board(),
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
