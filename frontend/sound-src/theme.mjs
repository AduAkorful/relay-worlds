// The Relay Worlds theme, a trap song that is the main page's music: D minor (Dm, Bb, Gm, A) at 140 BPM, felt in
// half time, with a hook grown from the relay motif. score.mjs renders its intro once and loops the hook and verse.
import { SR, TAU, hz, rand, reseed, filter, reverb, pingPong, pump, kick, snare, clap, hat, rim, crash, whoosh, epiano, pluck } from "./dsp.mjs";
import * as F from "./folk.mjs";
import * as B from "./battle.mjs";

export const BPM = 140;
/** One bar, as a whole number of samples, so every pass of the loop lands on the same ones. */
export const BAR = Math.round((240 / BPM) * SR) / SR;

// ---------- The tune ----------

const CHORDS = [
  { root: 38, notes: [62, 65, 69] }, // Dm
  { root: 34, notes: [62, 65, 70] }, // Bb
  { root: 31, notes: [62, 67, 70] }, // Gm
  { root: 33, notes: [61, 64, 69] }, // A
];
// The hook grows from the relay motif: D, A, G, F. Four bars of [midi or null, beats].
const HOOK = [
  [[74, 0.75], [81, 0.75], [79, 0.5], [77, 1], [null, 0.5], [74, 0.5]],
  [[74, 0.75], [77, 0.75], [79, 0.5], [77, 1.5], [null, 0.5]],
  [[74, 0.75], [82, 0.75], [81, 0.5], [79, 1], [77, 0.5], [79, 0.5]],
  [[81, 1.5], [76, 0.5], [73, 1], [76, 1]],
];

function phrase(notes, t0, beat, play) {
  let t = t0;
  for (const [note, beats] of notes) {
    if (note != null) play(note, beats * beat, t);
    t += beats * beat;
  }
}

// ---------- Instruments of the genre ----------

/** The 808: a long saturated sine that can slide in from another note. */
function sub808(midi, dur, { from = midi, glide = 0.07 } = {}) {
  const o = new Float32Array(Math.floor((dur + 0.08) * SR));
  let ph = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    const m = midi + (from - midi) * Math.exp(-t / glide);
    ph += (TAU * hz(m) * (1 + 0.9 * Math.exp(-t / 0.012))) / SR;
    o[i] = Math.tanh(Math.sin(ph) * 2.6) * Math.exp(-t / 1.1) * Math.min(1, t / 0.003) * (t > dur ? Math.exp(-(t - dur) / 0.02) : 1) * 0.85;
  }
  return o;
}

// ---------- The desk ----------

class Desk {
  constructor(sec) {
    const n = Math.ceil(sec * SR);
    const bus = () => ({ L: new Float32Array(n), R: new Float32Array(n) });
    this.drums = bus(); this.music = bus(); this.send = bus(); this.echo = bus();
    this.kicks = [];
  }
  put(to, b, t, { g = 1, pan = 0, rev = 0, echo = 0 } = {}) {
    const s = Math.floor(t * SR);
    const a = ((pan + 1) * Math.PI) / 4;
    const gl = Math.cos(a) * g * Math.SQRT2, gr = Math.sin(a) * g * Math.SQRT2;
    const dst = this[to];
    for (let i = 0; i < b.length && s + i < dst.L.length; i++) {
      if (s + i < 0) continue;
      dst.L[s + i] += b[i] * gl; dst.R[s + i] += b[i] * gr;
      if (rev) { this.send.L[s + i] += b[i] * gl * rev; this.send.R[s + i] += b[i] * gr * rev; }
      if (echo) { this.echo.L[s + i] += b[i] * gl * echo; this.echo.R[s + i] += b[i] * gr * echo; }
    }
  }
  /** A kick, which also tells the rest of the band to duck. */
  boom(t, g = 1, opts = {}) {
    this.put("drums", kick({ f0: 50, f1: 150, decay: 0.16, drive: 2.4, ...opts }), t, { g });
    this.kicks.push(t);
  }
  /** The echo, the pump, the room and the tone. Returns [L, R] at the desk's own level. */
  mix() {
    pingPong(this.music.L, this.music.R, this.echo.L, this.echo.R, Math.round((45 / BPM) * SR), 0.32, 3500, 0.4);
    pump([this.music.L, this.music.R], this.kicks, 0.45, 0.09, 0.3);
    const L = new Float32Array(this.music.L.length), R = new Float32Array(L.length);
    const rL = reverb(this.send.L, 0, { room: 0.8, damp: 0.45 }), rR = reverb(this.send.R, 23, { room: 0.8, damp: 0.45 });
    for (let i = 0; i < L.length; i++) {
      L[i] = this.drums.L[i] + this.music.L[i] + rL[i] * 0.5;
      R[i] = this.drums.R[i] + this.music.R[i] + rR[i] * 0.5;
    }
    for (const side of [L, R]) {
      filter(side, "hp", 30);
      const mid = filter(Float32Array.from(side), "bp", 1800, 0.6);
      const top = filter(Float32Array.from(side), "hp", 6000);
      for (let i = 0; i < side.length; i++) side[i] += 0.3 * mid[i] + 0.35 * top[i];
    }
    return [L, R];
  }
}

// ---------- The arrangement ----------

/** The sections' lengths in bars. The tune runs at half speed: one chord, and one bar of the hook, every two bars. */
export const INTRO_BARS = 8;
export const LOOP_BARS = 32;
const intro = Array.from({ length: INTRO_BARS }, (_, i) => ({ part: "intro", i, of: INTRO_BARS }));
/** The loop: sixteen bars of hook, then sixteen of the open verse. */
const loop = Array.from({ length: LOOP_BARS }, (_, i) => ({ part: i < 16 ? "hook" : "verse", i: i % 16, of: 16 }));

/** Plays one bar of the arrangement at the times `at` gives in sixteenths. */
function playBar(d, { part, i, of }, at) {
  const beat = 60 / BPM, six = beat / 4;
  const chord = CHORDS[Math.floor(i / 2) % 4];
  const hook = part === "hook", verse = part === "verse";
  const rise = i === of - 1;
  // The dark bed: a choir and a plucked figure turning over the chord.
  if (i % 2 === 0) d.put("music", B.choir(chord.notes.map((n) => n - 12), BAR * 1.95, { attack: 0.25, release: 0.25 }), at(0), { g: hook ? 0.24 : 0.18, rev: 0.45 });
  if (!hook) [0, 2, 1, 2, 0, 2, 1, 2].forEach((j, k) => d.put("music", pluck(hz(chord.notes[j]), six * 1.4, 0.35), at(k * 2), { g: verse ? 0.13 : 0.2, pan: k % 2 ? 0.35 : -0.35, rev: 0.3, echo: 0.2 }));
  if (hook && i % 2 === 0) {
    phrase(HOOK[Math.floor(i / 2) % 4], at(0), beat * 2, (n, dur, t) => {
      d.put("music", F.bell(hz(n), { glass: true, ring: 0.55 }), t, { g: 0.34, pan: -0.15, rev: 0.35, echo: 0.28 });
      d.put("music", epiano(hz(n - 12), dur * 0.8, 1), t, { g: 0.24, pan: 0.15, rev: 0.25 });
      // The second time round, the brass takes the tune too.
      if (i >= 8) d.put("music", B.brass([n - 24, n - 12], dur * 0.85, { vel: 0.9, open: 2200 }), t, { g: 0.24, rev: 0.3 });
    });
  }
  if (part !== "intro") {
    // Clap on three, sliding 808s under the kicks, and hats that roll.
    d.put("drums", clap(), at(8), { g: 0.7, rev: 0.2 });
    d.put("drums", snare(180), at(8), { g: 0.4, rev: 0.14 });
    const line = i % 2 ? [[0, 0, 3, 0], [3, 0, 3, 0], [10, 0, 3.5, 0], [14, 12, 2, 0]] : [[0, 0, 6, 0], [7, 0, 2.5, 0], [11, 0, 4, -5]];
    for (const [s, iv, len, slide] of line) {
      d.boom(at(s), 0.7, { decay: 0.09, len: 0.2 });
      d.put("music", sub808(chord.root + iv, len * six, { from: chord.root + iv + slide }), at(s), { g: 0.5 });
    }
    for (let s = 0; s < 16; s += 2) d.put("drums", hat(0.045, 0.012, 8200), at(s), { g: s % 4 ? 0.2 : 0.28, pan: 0.2 });
    const roll = i % 4 === 1 ? [12, 6, 0.5] : i % 4 === 3 ? [8, 24, 1 / 3] : null;
    if (roll) for (let k = 0; k < roll[1]; k++) d.put("drums", hat(0.03, 0.008, 8800), at(roll[0] + k * roll[2]), { g: 0.09 + (k % 3) * 0.04, pan: -0.25 + (k % 8) * 0.07 });
    if (i % 8 === 7) d.put("drums", rim(2100), at(14), { g: 0.4, pan: -0.35, echo: 0.3 });
  } else if (i >= 4) {
    for (let s = 0; s < 16; s += 2) d.put("drums", hat(0.045, 0.012, 8200), at(s), { g: 0.14, pan: 0.2 });
  }
  // A rise into the next section, and a great stroke where the hook lands.
  if (rise) {
    d.put("drums", whoosh(BAR * 0.9), at(2), { g: 0.26, rev: 0.25 });
    for (let k = 0; k < 8; k++) d.put("drums", snare(220), at(12 + k * 0.5), { g: 0.12 + k * 0.05 });
  }
  if (hook && i === 0) { d.put("drums", crash(1.6), at(0), { g: 0.24, rev: 0.25 }); d.put("drums", B.warDrum(1, 44), at(0), { g: 0.5, rev: 0.4 }); }
}

/** Renders `bars` one after another from `start` seconds. Each bar's randomness depends only on its place in its section. */
function render(bars, start, tail) {
  const d = new Desk(start + bars.length * BAR + tail);
  const six = 15 / BPM;
  bars.forEach((bar, b) => {
    reseed(140000 + (bar.part === "intro" ? 0 : bar.part === "hook" ? 100 : 200) + bar.i);
    playBar(d, bar, (s = 0) => (Math.round((start + b * BAR) * SR) + Math.round(s * six * SR) + 0.5) / SR);
  });
  return d.mix();
}

/** The intro, ringing on past its last bar so it can lie over the start of the loop. `bedAt` is where the loop begins. */
export function themeIntro() {
  const start = 0.05;
  const [L, R] = render(intro, start, 2.5);
  return { L, R, bedAt: start + INTRO_BARS * BAR };
}

/** Three passes of the loop. The middle one starts at `from` samples and has the seam's wrap on both sides. */
export function themeLoop() {
  const [L, R] = render([...loop, ...loop, ...loop], 0, 1);
  return { L, R, length: LOOP_BARS * BAR };
}
