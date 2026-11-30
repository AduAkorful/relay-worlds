// Plan 32, step S1: an audition of the folk palette, one sketch per world, and the sound effects.
//   node sound-src/audition.mjs   (writes sound-src/out/*.wav)
// Everything is synthesized from a seeded random source, so a rerun writes the same files.
import { mkdirSync } from "node:fs";
import { SR, hz, rand, reseed, filter, reverb, heartbeat, clap, writeWav } from "./dsp.mjs";
import * as F from "./folk.mjs";

const OUT = new URL("./out/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

// ---------- Mixing ----------

class Mix {
  constructor(sec) {
    const n = Math.ceil(sec * SR);
    this.L = new Float32Array(n); this.R = new Float32Array(n);
    this.sL = new Float32Array(n); this.sR = new Float32Array(n);
  }
  /** Places a mono sound at `t` seconds, panned -1..1, with a reverb send. */
  put(b, t, { g = 1, pan = 0, rev = 0.25, loose = true } = {}) {
    // A player is never exactly on the grid or exactly as loud twice: a few milliseconds and a few percent.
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
  /** Mixes another Mix in, through a low-pass when `muffle` is a cutoff (a sound heard through a wall). */
  absorb(m, muffle) {
    for (const [a, b] of [[this.L, m.L], [this.R, m.R], [this.sL, m.sL], [this.sR, m.sR]]) {
      if (muffle) filter(b, "lp", muffle, 0.8);
      for (let i = 0; i < a.length; i++) a[i] += b[i];
    }
  }
  /** The room: reverb scaled so its level is `wet` of the dry mix, a high-pass, and peak at 0.9. */
  finish(path, { wet = 0.35, room = 0.8, damp = 0.45 } = {}) {
    const rL = reverb(this.sL, 0, { room, damp }), rR = reverb(this.sR, 23, { room, damp });
    const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length) || 1e-9;
    const k = (wet * rms(this.L)) / rms(rL);
    for (let i = 0; i < this.L.length; i++) { this.L[i] += rL[i] * k; this.R[i] += rR[i] * k; }
    filter(this.L, "hp", 38); filter(this.R, "hp", 38);
    let peak = 0;
    for (let i = 0; i < this.L.length; i++) peak = Math.max(peak, Math.abs(this.L[i]), Math.abs(this.R[i]));
    const fade = Math.floor(0.4 * SR);
    for (let i = 0; i < this.L.length; i++) {
      const g = (0.9 / peak) * Math.min(1, (this.L.length - i) / fade);
      this.L[i] *= g; this.R[i] *= g;
    }
    writeWav(path, this.L, this.R);
    console.log("wrote", path, (this.L.length / SR).toFixed(1) + " s");
  }
}

// ---------- Music theory ----------

const MODES = { dorian: [0, 2, 3, 5, 7, 9, 10], aeolian: [0, 2, 3, 5, 7, 8, 10], mixolydian: [0, 2, 4, 5, 7, 9, 10] };
const degree = (tonic, mode, d) => tonic + 12 * Math.floor(d / 7) + MODES[mode][((d % 7) + 7) % 7];
// The storyteller's motif, shared by every world: degrees 1, 5, 4, 3 of the world's own mode.
const MOTIF = [0, 4, 3, 2];

/** Plays a melody of [midi, beats] (midi null is a rest) on an instrument, with an optional grace note (a cut) before marked notes. */
function melody(m, notes, t0, beat, play, base) {
  let t = t0;
  const total = notes.reduce((s, n) => s + n[1], 0);
  let pos = 0;
  for (const [note, beats, orn] of notes) {
    const dur = beats * beat;
    // The phrase breathes: it swells toward its middle and falls away at the end.
    const opts = { ...base, g: (base.g ?? 1) * (0.84 + 0.26 * Math.sin(Math.PI * Math.min(1, (pos + beats / 2) / total))) };
    pos += beats;
    if (note != null) {
      if (orn === "cut") { m.put(play(hz(note + 2), 0.045), t, { ...opts, g: (opts.g ?? 1) * 0.7 }); m.put(play(hz(note), dur * 0.92 - 0.045), t + 0.045, opts); }
      else m.put(play(hz(note), dur * 0.92), t, opts);
    }
    t += dur;
  }
  return t;
}

// ---------- 0. The main page: "Once upon a time" ----------
// An opening like a storybook film's: a music box alone, a harp sweeps the curtain open, the tale's theme on the
// whistle, then the whole company swells and lands on a warm D major. Then the quiet bed the hub sits in.

function hub() {
  reseed(6);
  const T = 74; // D5
  // The tale's theme: eight bars of 3/4 in D Dorian, opening on the storyteller's motif (D A G F).
  const THEME = [
    [[74, 1], [81, 1], [79, 1]],
    [[77, 2], [76, 1]],
    [[74, 1], [76, 1], [77, 1]],
    [[69, 3]],
    [[74, 1], [81, 1], [83, 1]],
    [[84, 2], [81, 1]],
    [[79, 1], [77, 1], [76, 1]],
    [[74, 3]],
  ];
  const HARM = ["Dm", "C", "Dm", "Am", "Dm", "F", "C", "Dm"];
  const CH = {
    Dm: { root: 38, mid: [57, 62, 65] }, C: { root: 36, mid: [55, 60, 64] }, Am: { root: 45, mid: [57, 60, 64] },
    F: { root: 41, mid: [57, 60, 65] }, G: { root: 43, mid: [55, 59, 62] }, D: { root: 38, mid: [57, 62, 66] },
  };
  const m = new Mix(96);
  let t = 0.4;

  // A. "Once upon a time": the music box alone, slow and free, with a little wind. The last bar holds back.
  m.put(F.wind(14, { lo: 300, hi: 800, gust: 0.08 }), 0, { g: 0.22, rev: 0.4 });
  const mbBeats = [0.98, 0.98, 1, 1.04];
  THEME.slice(0, 4).forEach((row, k) => {
    let bt = t;
    for (const [n, beats] of row) { m.put(F.musicBox(hz(n + 12), 0.8), bt, { g: 0.28, pan: 0.15, rev: 0.55 }); bt += beats * mbBeats[k]; }
    t = bt;
  });
  t += 0.5;

  // The curtain: a harp sweeps up two octaves of the mode, and a soft kettle drum.
  const sweep = [];
  for (let d = 0; d <= 14; d++) sweep.push(degree(50, "dorian", d));
  sweep.forEach((n, k) => m.put(F.harp(hz(n), 2.2, 0.5 + k / 30), t + k * 0.075, { g: 0.42, pan: -0.5 + k / 14, rev: 0.55 }));
  m.put(F.timpani(hz(38), 0.45), t + 0.05, { g: 0.5 });
  t += 15 * 0.075 + 0.35;

  // B. The tale: the theme on the whistle, a harp waltz under it, strings arriving from far off.
  const beat = 60 / 72, bar = beat * 3;
  const waltz = (b0, names, g = 0.5) => names.forEach((c, k) => {
    const at = b0 + k * bar;
    m.put(F.harp(hz(CH[c].root), bar, 0.9), at, { g: g * 1.1, pan: -0.2, rev: 0.4 });
    for (const bt of [1, 2]) CH[c].mid.forEach((n, j) => m.put(F.harp(hz(n), beat * 0.9, 0.55), at + bt * beat + j * 0.012, { g: g * 0.45, pan: 0.1 + j * 0.1, rev: 0.4 }));
  });
  const bStart = t;
  waltz(bStart, HARM);
  HARM.forEach((c, k) => { if (k >= 2) m.put(F.strings([CH[c].root + 12, ...CH[c].mid], bar * 0.98, { attack: 1.1 }), bStart + k * bar, { g: 0.2 + k * 0.02, rev: 0.6, loose: false }); });
  THEME.forEach((row, k) => melody(m, row.map(([n, b], j) => [n, b, j === 0 && k % 2 === 0 ? "cut" : undefined]), bStart + k * bar, beat, (f, d) => F.whistle(f, d), { g: 0.42, pan: 0.05, rev: 0.4 }));
  t = bStart + 8 * bar;

  // C. The whole company: the theme again in octaves on whistle and horn, full strings, kettle drums, and a swell
  // that lands on D major for the last bar: the tale is about to begin.
  const cStart = t;
  const HARM2 = ["Dm", "C", "Dm", "Am", "Dm", "F", "G", "D"];
  waltz(cStart, HARM2, 0.6);
  HARM2.forEach((c, k) => {
    const at = cStart + k * bar;
    m.put(F.strings([CH[c].root, CH[c].root + 12, CH[c].root + 19, ...CH[c].mid, CH[c].mid[2] + 12], k === 7 ? bar * 2.4 : bar * 0.98, { attack: k === 0 ? 0.5 : 0.35, cut: 2800, release: k === 7 ? 2.5 : 1 }), at, { g: 0.3, rev: 0.6, loose: false });
    m.put(F.timpani(hz(CH[c].root < 40 ? CH[c].root + 12 : CH[c].root), k === 7 ? 1 : 0.65), at, { g: 0.55, rev: 0.3 });
  });
  // A kettle-drum roll that grows into the last bar.
  for (let k = 0; k < 14; k++) m.put(F.timpani(hz(45), 0.15 + k * 0.05), cStart + 6.5 * bar + k * (bar * 1.5 / 14), { g: 0.4, rev: 0.3 });
  const LAST = THEME.slice(0, 7).concat([[[78, 3]]]); // ends on F#: the major third
  LAST.forEach((row, k) => {
    const at = cStart + k * bar;
    const notes = k === 7 ? [[74, 0.5], [78, 2.5 + 3]] : row;
    melody(m, notes, at, beat, (f, d) => F.whistle(f, d, { vel: 1 }), { g: 0.44, pan: 0.05, rev: 0.4 });
    melody(m, notes.map(([n, b]) => [n - 12, b]), at, beat, (f, d) => F.hornCall(f, d, 0.8), { g: 0.16, pan: -0.15, rev: 0.5 });
  });
  const end = cStart + 7 * bar;
  [38, 50, 57, 62, 66, 69, 74, 78].forEach((n, k) => m.put(F.harp(hz(n), 3.5), end + k * 0.07, { g: 0.42, pan: -0.4 + k * 0.1, rev: 0.6 }));
  m.put(F.bell(hz(74), { glass: true, ring: 1.6 }), end, { g: 0.35, rev: 0.8 });
  m.put(F.bell(hz(86), { glass: true, ring: 1.4 }), end + 0.4, { g: 0.22, rev: 0.8 });
  t = end + bar * 2.6;

  // D. The bed the hub sits in afterwards: harp turning over a soft drone, a music-box line now and then.
  const dStart = t;
  m.put(F.drone([38, 45], 8 * bar + 1, { bright: 0.55 }), dStart, { g: 0.2 });
  const bed = ["Dm", "C", "G", "Dm", "Dm", "C", "Am", "Dm"];
  bed.forEach((c, k) => {
    const at = dStart + k * bar;
    const ch = CH[c];
    [ch.root + 12, ch.mid[0], ch.mid[1], ch.mid[2], ch.mid[1], ch.mid[0]].forEach((n, j) => m.put(F.harp(hz(n), 1.4, 0.55), at + j * beat / 2, { g: 0.3, pan: -0.3 + j * 0.1, rev: 0.5 }));
  });
  for (const k of [1, 5]) MOTIF.forEach((d, j) => m.put(F.musicBox(hz(degree(T + 12, "dorian", d)), 0.6), dStart + k * bar + j * beat, { g: 0.32, pan: 0.3, rev: 0.6 }));
  t = dStart + 8 * bar + 3;

  console.log(`hub: opening ${(dStart - 0.4).toFixed(1)} s, then the bed`);
  m.L = m.L.subarray(0, Math.ceil(t * SR)); m.R = m.R.subarray(0, Math.ceil(t * SR));
  m.sL = m.sL.subarray(0, Math.ceil(t * SR)); m.sR = m.sR.subarray(0, Math.ceil(t * SR));
  m.finish(OUT + "0-hub.wav", { wet: 0.45, room: 0.86, damp: 0.42 });
}

// ---------- 1. The palette ----------

function palette() {
  reseed(1);
  const m = new Mix(34);
  let t = 0.3;
  const next = (s) => { const a = t; t += s; return a; };
  // Harp: a rolled D minor chord.
  let at = next(3.2);
  [50, 57, 62, 65, 69, 74].forEach((n, k) => m.put(F.harp(hz(n), 2.2), at + k * 0.14, { g: 0.6, pan: -0.3 + k * 0.1 }));
  // Lute: a little G phrase.
  at = next(2.6);
  [[55, 0], [62, 0.25], [67, 0.5], [71, 0.75], [69, 1], [67, 1.25], [62, 1.5]].forEach(([n, d]) => m.put(F.lute(hz(n), 0.3), at + d, { g: 0.8 }));
  // Whistle, then the low whistle.
  at = next(3);
  melody(m, [[74, 1], [81, 1, "cut"], [79, 0.5], [77, 0.5], [76, 0.5], [74, 1.2]], at, 0.42, (f, d) => F.whistle(f, d), { g: 0.5 });
  at = next(3);
  melody(m, [[57, 1], [64, 1, "cut"], [62, 0.5], [60, 0.5], [59, 0.5], [57, 1.2]], at, 0.42, (f, d) => F.whistle(f, d, { low: true }), { g: 0.7 });
  // Drone: D and A, then up a fifth.
  at = next(4.2);
  m.put(F.drone([38, 45], 3.6), at, { g: 0.5 });
  // Frame drum and tabor.
  at = next(3);
  [[1, 0], [0, 0.36], [0, 0.54], [1, 0.72], [0, 1.08], [0, 1.26], [1, 1.44], [1, 1.62], [0, 1.98]].forEach(([low, d]) => m.put(F.frame(!!low), at + d, { g: low ? 0.9 : 0.6 }));
  at = next(2);
  for (let k = 0; k < 6; k++) m.put(F.tabor(k % 2 ? 0.5 : 0.9), at + k * 0.18, { g: 0.6 });
  // Hand bell, glass bell.
  at = next(2.8);
  m.put(F.bell(hz(74)), at, { g: 0.5, pan: -0.2 });
  at = next(3.2);
  MOTIF.forEach((d, k) => m.put(F.bell(hz(degree(74, "dorian", d)), { glass: true }), at + k * 0.45, { g: 0.4, pan: 0.2 }));
  // Wind and birds, the hall.
  at = next(4);
  m.put(F.wind(3.8), at, { g: 0.7 });
  [0.4, 1.3, 2.1, 2.9].forEach((d, k) => m.put(F.bird(k), at + d, { g: 0.35, pan: k % 2 ? 0.6 : -0.6 }));
  at = next(3);
  m.put(F.murmur(2.8), at, { g: 0.6 });
  m.finish(OUT + "1-palette.wav", { wet: 0.3 });
}

// ---------- 2. Lantern: a keeper alone at night ----------

function lantern() {
  reseed(2);
  const beat = 60 / 66, bar = beat * 3, e = beat / 2;
  const bars = 14, len = bars * bar + 4;
  const m = new Mix(len);
  const at = (b, bt = 0) => 0.2 + b * bar + bt * beat;
  const T = 62; // D4
  const chords = { Dm: [50, 57, 62, 65, 69, 65], C: [48, 55, 60, 64, 67, 64], G: [43, 50, 55, 59, 62, 59], Am: [45, 52, 57, 60, 64, 60] };
  const arp = (b, name, g = 0.45) => chords[name].forEach((n, k) => m.put(F.harp(hz(n), 1.6, 0.8), at(b) + k * e, { g, pan: -0.35 + k * 0.12, rev: 0.4 }));

  // Bars 0-2, waiting for a partner: the drone and wind through the wall, a far bell.
  const wall = new Mix(len);
  wall.put(F.drone([38, 45], 3 * bar), at(0), { g: 0.45 });
  wall.put(F.wind(3 * bar + 1, { lo: 250, hi: 700 }), at(0), { g: 0.9 });
  MOTIF.forEach((d, k) => wall.put(F.bell(hz(degree(T + 12, "dorian", d)), { glass: true, vel: 0.5 }), at(1) + k * beat * 0.75, { g: 0.3, rev: 0.7 }));
  m.absorb(wall, 700);

  // Bars 3-7, a floor in play: the drone opens, the harp turns, the lantern's bell answers.
  m.put(F.drone([38, 45], 5 * bar), at(3), { g: 0.38 });
  m.put(F.wind(5 * bar, { lo: 300, hi: 900 }), at(3), { g: 0.25 });
  ["Dm", "C", "G", "Dm", "Am"].forEach((c, k) => arp(3 + k, c, 0.4 + k * 0.03));
  for (const b of [4, 6]) MOTIF.forEach((d, k) => m.put(F.bell(hz(degree(T + 12, "dorian", d)), { glass: true }), at(b) + k * beat * 0.75, { g: 0.32, pan: 0.25, rev: 0.6 }));

  // Bars 8-9, the last try: everything falls away to the drone and a slow heartbeat.
  m.put(F.drone([38, 45], 2 * bar + 0.5, { bright: 0.6 }), at(8), { g: 0.42 });
  for (const b of [8, 9]) { m.put(heartbeat(), at(b), { g: 0.9, rev: 0.1 }); m.put(F.harp(hz(38), 2.4, 0.5), at(b, 1.5), { g: 0.35 }); }

  // Bars 10-13, the vault opens: the whole tune for the first time, on the whistle.
  m.put(F.drone([38, 45, 50], 4 * bar + 1.5), at(10), { g: 0.34 });
  m.put(F.bell(hz(74), { glass: true, ring: 1.4 }), at(10), { g: 0.35, rev: 0.7 });
  ["Dm", "C", "G", "Dm"].forEach((c, k) => arp(10 + k, c, 0.42));
  for (const b of [10, 11, 12, 13]) m.put(F.frame(true, 0.55), at(b), { g: 0.6, rev: 0.3 });
  melody(m, [
    [74, 1], [81, 1, "cut"], [79, 1],           // the motif: D A G
    [77, 1.5], [76, 0.5], [74, 1],              // F, then home through E
    [79, 1], [83, 1], [81, 1, "cut"],           // up to the Dorian B
    [74, 3, "cut"],                             // home
  ], at(10), beat, (f, d) => F.whistle(f, d), { g: 0.42, pan: 0.1, rev: 0.35 });
  [50, 57, 62, 65, 69, 74].forEach((n, k) => m.put(F.harp(hz(n), 3), at(13, 2) + k * 0.06, { g: 0.4, pan: -0.3 + k * 0.12, rev: 0.5 }));
  m.finish(OUT + "2-lantern.wav", { wet: 0.42, room: 0.84 });
}

// ---------- 3. The Duel: a hall before a contest ----------

function duel() {
  reseed(3);
  const beat = 60 / 84, bar = beat * 4, e = beat / 2;
  const bars = 12, len = bars * bar + 3;
  const m = new Mix(len);
  const at = (b, bt = 0) => 0.2 + b * bar + bt * beat;
  const procession = (b, g = 1) => {
    // BOOM . tak tak | BOOM . tak .
    [[1, 0], [0, 1], [0, 1.5], [1, 2], [0, 3]].forEach(([low, bt]) => m.put(F.frame(!!low, low ? 1 : 0.7), at(b, bt), { g: g * (low ? 0.9 : 0.55), rev: 0.25 }));
    for (const bt of [1, 3]) m.put(F.tabor(0.6), at(b, bt), { g: g * 0.3, pan: 0.3, rev: 0.2 });
  };
  const dawn = (f, d) => F.whistle(f, d);
  const dusk = (f, d) => F.whistle(f, d, { low: true });

  // Bars 0-1, waiting for the challenge: a hall full of people, a drum somewhere inside.
  const hall = new Mix(len);
  hall.put(F.murmur(2 * bar + 0.5), at(0), { g: 0.9 });
  hall.put(F.drone([45, 52], 2 * bar), at(0), { g: 0.3 });
  for (const b of [0, 1]) for (const bt of [0, 2]) hall.put(F.frame(true), at(b, bt), { g: 0.7 });
  m.absorb(hall, 600);

  // Bars 2-5, the game: the procession, Dawn's high whistle and Dusk's low one trading phrases.
  m.put(F.drone([45, 52], 4 * bar), at(2), { g: 0.32 });
  [45, 43, 41, 43].forEach((n, k) => { procession(2 + k); m.put(F.harp(hz(n), bar), at(2 + k), { g: 0.5, rev: 0.3 }); });
  melody(m, [[69, 1], [76, 1, "cut"], [74, 1], [72, 1]], at(2), beat, dawn, { g: 0.42, pan: -0.35 });          // Dawn: the motif
  melody(m, [[59, 1], [60, 0.5], [59, 0.5], [57, 2]], at(3), beat, dusk, { g: 0.62, pan: 0.35 });              // Dusk answers
  melody(m, [[72, 0.5], [74, 0.5], [76, 1], [79, 1, "cut"], [76, 1]], at(4), beat, dawn, { g: 0.42, pan: -0.35 });
  melody(m, [[62, 1], [60, 1], [59, 1], [64, 1]], at(5), beat, dusk, { g: 0.62, pan: 0.35 });

  // Bars 6-7, check and a clock running down: the drone climbs a fifth, the tabor ticks, Dawn holds one note.
  m.put(F.drone([52, 59], 2 * bar), at(6), { g: 0.36, bright: 1.3 });
  for (const b of [6, 7]) {
    m.put(F.frame(true), at(b), { g: 1 }); m.put(F.frame(true, 0.7), at(b, 0.5), { g: 0.8 });
    for (let k = 0; k < 8; k++) m.put(F.tabor(k % 2 ? 0.55 : 0.9), at(b, k / 2), { g: 0.45, pan: 0.2 });
  }
  m.put(F.whistle(hz(76), 2 * bar - 0.3, { vel: 0.9 }), at(6), { g: 0.36, pan: -0.35 });

  // Bars 8-11, mate: the winner's whistle takes the whole tune over the full band.
  m.put(F.drone([45, 52, 57], 4 * bar + 1), at(8), { g: 0.3 });
  [45, 43, 41, 45].forEach((n, k) => { procession(8 + k, 1.1); m.put(F.harp(hz(n), bar), at(8 + k), { g: 0.5, rev: 0.3 }); m.put(F.harp(hz(n + 12), bar), at(8 + k, 0.5), { g: 0.35 }); });
  melody(m, [
    [69, 0.5], [72, 0.5], [76, 1], [81, 1, "cut"], [79, 0.5], [76, 0.5],
    [74, 1], [79, 1], [77, 0.5], [76, 0.5], [74, 1],
    [72, 0.5], [71, 0.5], [69, 1], [76, 1, "cut"], [72, 1],
    [69, 4, "cut"],
  ], at(8), beat, dawn, { g: 0.44, pan: -0.15, rev: 0.3 });
  m.put(F.frame(true), at(11, 3.5), { g: 1 });
  m.finish(OUT + "3-duel.wav", { wet: 0.38, room: 0.86 });
}

// ---------- 4. Orchard: a work song through the year ----------

function orchard() {
  reseed(4);
  const e = 0.2, bar = 6 * e;
  const bars = 25, len = bars * bar + 3;
  const m = new Mix(len);
  const at = (b, k = 0) => 0.2 + b * bar + k * e;
  const CH = { G: [43, 50, 55, 59, 62], F: [41, 48, 53, 57, 60], C: [48, 55, 60, 64, 67], D: [38, 50, 57, 62, 65] };
  const lute = (b, name, full = false, g = 0.55) => {
    const c = CH[name];
    const pattern = full ? [[0, 0], [2, 1], [3, 2], [1, 3], [3, 4], [4, 5]] : [[0, 0], [3, 2], [1, 3], [4, 5]];
    pattern.forEach(([i, k]) => m.put(F.lute(hz(c[i]), 0.35, k === 0 ? 1 : 0.7), at(b, k), { g, pan: -0.25, rev: 0.25 }));
  };
  const jig = (b, g = 1) => {
    [[1, 0], [0, 1], [0, 2], [1, 3], [0, 4], [0, 5]].forEach(([low, k]) => m.put(F.frame(!!low, low ? 0.9 : 0.6), at(b, k), { g: g * (low ? 0.75 : 0.42), pan: 0.15, rev: 0.2 }));
  };
  const claps = (b, g = 1) => m.put(clap(), at(b, 3), { g: g * 0.22, pan: 0.4, rev: 0.3 });
  // The tune, eight bars of eighths, in G Mixolydian. Bar 4 holds the motif (G D C B).
  const TUNE = [
    [[74, 2], [71, 1], [67, 2], [71, 1]],
    [[74, 1], [76, 1], [74, 1], [71, 2], [69, 1]],
    [[72, 2], [69, 1], [65, 2], [69, 1]],
    [[67, 2], [74, 1, "cut"], [72, 2], [71, 1]],
    [[74, 2], [79, 1, "cut"], [77, 2], [74, 1]],
    [[76, 2], [79, 1], [76, 1], [74, 1], [72, 1]],
    [[77, 2], [72, 1], [69, 2], [72, 1]],
    [[71, 2], [69, 1], [67, 3, "cut"]],
  ];
  const SONG = ["G", "G", "F", "G", "G", "C", "F", "G"];
  const play = (b, rows, inst, opts) => rows.forEach((row, k) => melody(m, row, at(b + k), e, inst, opts));
  const whistle = (f, d) => F.whistle(f, d);

  // Bars 0-5, spring: the lute alone, and birds.
  ["G", "G", "F", "G", "C", "G"].forEach((c, k) => lute(k, c, false, 0.6));
  for (let k = 0; k < 9; k++) m.put(F.bird(k), at(0) + 0.3 + k * 0.75 + rand() * 0.2, { g: 0.28, pan: k % 2 ? 0.65 : -0.65, rev: 0.5 });

  // Bars 6-15, summer: the drum, the claps and the tune.
  SONG.forEach((c, k) => { lute(6 + k, c, true); jig(6 + k); if (k >= 2) claps(6 + k); });
  play(6, TUNE, whistle, { g: 0.4, pan: 0.1, rev: 0.25 });
  ["G", "D"].forEach((c, k) => { lute(14 + k, c, true); jig(14 + k); claps(14 + k); });

  // Bars 16-19, bad weather in the almanac: a low drone under the tune, the drum down to taps.
  m.put(F.drone([31, 38], 4 * bar + 0.4, { bright: 0.7 }), at(16), { g: 0.36 });
  m.put(F.wind(4 * bar, { lo: 250, hi: 650 }), at(16), { g: 0.35 });
  SONG.slice(0, 4).forEach((c, k) => { lute(16 + k, c, false, 0.5); m.put(F.frame(false, 0.6), at(16 + k, 3), { g: 0.35 }); });
  play(16, TUNE.slice(0, 4), (f, d) => F.whistle(f / 2, d, { low: true }), { g: 0.6, pan: 0.1 });

  // Bars 20-24, the harvest: the full band, the last phrase, a flourish.
  SONG.slice(4).forEach((c, k) => { lute(20 + k, c, true, 0.6); jig(20 + k, 1.15); claps(20 + k, 1.3); m.put(F.harp(hz(CH[c][0] + 12), bar), at(20 + k), { g: 0.35 }); });
  play(20, TUNE.slice(4), whistle, { g: 0.44, pan: 0.1, rev: 0.25 });
  for (let k = 0; k < 6; k++) m.put(F.frame(k === 0, 0.5 + k * 0.08), at(24, k * 0.5), { g: 0.5 });
  [43, 50, 55, 59, 62, 67, 71, 74].forEach((n, k) => m.put(F.lute(hz(n), 1.6), at(24, 1) + k * 0.04, { g: 0.45, pan: -0.4 + k * 0.1, rev: 0.4 }));
  m.finish(OUT + "4-orchard.wav", { wet: 0.32 });
}

// ---------- 5. Sound effects ----------

function effects() {
  reseed(5);
  const m = new Mix(46);
  let t = 0.3;
  const step = (s) => { const a = t; t += s; return a; };
  // All worlds.
  m.put(F.quill(), step(1.3), { g: 0.6 });
  m.put(F.seal(), step(1.3), { g: 0.9 });
  let a = step(1.6); [[69, 0], [65, 0.22]].forEach(([n, d]) => m.put(F.harp(hz(n), 0.8, 0.7), a + d, { g: 0.7 }));   // refused
  m.put(F.bell(hz(74)), step(2.6), { g: 0.55 });                                                                    // your turn
  a = step(1.6); [57, 62, 66, 69].forEach((n, k) => m.put(F.harp(hz(n), 1.2), a + k * 0.09, { g: 0.55 }));            // run accepted
  // Lantern.
  a = step(1.2); for (let k = 0; k < 4; k++) m.put(F.tile(1 - k * 0.1), a + k * 0.2, { g: 0.7, rev: 0.1 });
  m.put(F.latch(), step(1.1), { g: 0.7 });
  m.put(F.gutter(hz(74)), step(2), { g: 0.7 });
  a = step(3.2); m.put(F.match(), a, { g: 0.7 }); MOTIF.forEach((d, k) => m.put(F.bell(hz(degree(74, "dorian", d)), { glass: true }), a + 0.45 + k * 0.3, { g: 0.4 }));
  m.put(F.page(), step(1.2), { g: 0.7 });
  m.put(F.coins(), step(1.6), { g: 0.8 });
  // Duel.
  m.put(F.piece(false), step(0.6), { g: 0.8 });
  m.put(F.piece(true), step(1.2), { g: 0.8 });
  m.put(F.steel(), step(2), { g: 0.6 });
  a = step(2.2); m.put(F.frame(true), a, { g: 1 }); m.put(F.whistle(hz(76), 1.4, { vel: 0.9 }), a + 0.05, { g: 0.4 });     // check
  a = step(1.8); m.put(F.whistle(hz(69), 0.12), a, { g: 0.4 }); [[74, 0.15, 0.25], [79, 0.4, 0.25], [81, 0.65, 0.7]].forEach(([n, d, l]) => m.put(F.whistle(hz(n), l), a + d, { g: 0.42 }));   // promotion
  // Orchard.
  m.put(F.earth(), step(1), { g: 0.9 });
  a = step(2); m.put(F.spade(), a, { g: 0.9 }); [67, 71, 74].forEach((n, k) => m.put(F.lute(hz(n), 0.4), a + 0.45 + k * 0.16, { g: 0.6 }));   // plant an apple
  a = step(1.6); [0, 0.8].forEach((d, k) => m.put(F.bird(k), a + d, { g: 0.4, pan: k ? 0.5 : -0.5 }));                                    // fair
  m.put(F.frost(79), step(2.8), { g: 0.6 });
  m.put(F.flood(), step(3), { g: 0.6 });
  m.put(F.drought(), step(3), { g: 0.5 });
  a = step(3); m.put(F.frame(true), a, { g: 0.8 }); [55, 59, 62, 67, 71, 74, 79, 83].forEach((n, k) => m.put(F.lute(hz(n), 0.5), a + 0.2 + k * 0.15, { g: 0.5 }));   // season, then the harvest count
  m.finish(OUT + "5-effects.wav", { wet: 0.22, room: 0.7 });
}

const parts = { hub, palette, lantern, duel, orchard, effects };
const only = process.argv.slice(2);
for (const [name, fn] of Object.entries(parts)) if (!only.length || only.includes(name)) fn();
