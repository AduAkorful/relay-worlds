// Sound for the player app: the score each page asks for, stingers in the world's key, and effects.
// Nothing loads and nothing plays until the player turns sound on; the browser then starts audio on their next tap.
// Every sound has a plain synthesized beep behind it, used when its file did not load.
import { useEffect, useRef, useSyncExternalStore } from "react";
import { createScore } from "./engine";
import { SCORE_EFFECTS } from "./manifest";
import { LEVELS } from "./mix";
import type { ScoreStyle } from "./states";

const KEY = "relay-worlds:sound";
const MUSIC_KEY = "relay-worlds:sound-music";
const EFFECTS_KEY = "relay-worlds:sound-effects";
const INTRO_KEY = "relay-worlds:intro";
const BASE = "/audio/score";

export type SoundSettings = {
  /** Sound is on. */
  on: boolean;
  /** The player has answered the "Play with sound?" offer, either way. */
  chosen: boolean;
  /** 0 to 1. */
  music: number;
  /** 0 to 1. */
  effects: number;
};

function readSettings(): SoundSettings {
  const get = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
  const level = (key: string, fallback: number) => {
    const n = Number(get(key));
    return get(key) !== null && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : fallback;
  };
  const on = get(KEY);
  return { on: on === "1", chosen: on !== null, music: level(MUSIC_KEY, 0.8), effects: level(EFFECTS_KEY, 0.9) };
}

const put = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* this visit only */ } };

let settings: SoundSettings = typeof window === "undefined" ? { on: false, chosen: false, music: 0.8, effects: 0.9 } : readSettings();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => { listeners.add(listener); return () => void listeners.delete(listener); };

// ---------- The audio graph ----------

let ctx: AudioContext | null = null;
let musicBus: GainNode | null = null;
let effectsBus: GainNode | null = null;
let stingerBus: GainNode | null = null;
const effects = new Map<string, AudioBuffer>();
let effectsLoading = false;

const ext = () => {
  try { return new Audio().canPlayType('audio/ogg; codecs="vorbis"') ? "ogg" : "m4a"; } catch { return "m4a"; }
};
const fetchFile = (url: string) => fetch(url).then((res) => (res.ok ? res.arrayBuffer() : null)).catch(() => null);

const score = createScore({
  base: BASE,
  ext,
  fetch: fetchFile,
  introOnce: () => {
    try {
      if (sessionStorage.getItem(INTRO_KEY)) return false;
      sessionStorage.setItem(INTRO_KEY, "1");
      return true;
    } catch {
      return false;
    }
  },
});

function hidden() {
  return typeof document !== "undefined" && document.hidden;
}

function ensure(): boolean {
  if (ctx) return true;
  if (!settings.on || typeof window === "undefined") return false;
  const Context = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Context) return false;
  // 32 kHz keeps a world's decoded stems near 50 MB; the folk instruments have little above 16 kHz.
  try { ctx = new Context({ sampleRate: 32000, latencyHint: "interactive" }); } catch { ctx = new Context(); }
  musicBus = ctx.createGain();
  musicBus.gain.value = hidden() ? 0 : settings.music;
  effectsBus = ctx.createGain();
  effectsBus.gain.value = settings.effects;
  stingerBus = ctx.createGain();
  stingerBus.gain.value = LEVELS.stinger;
  musicBus.connect(ctx.destination);
  effectsBus.connect(ctx.destination);
  stingerBus.connect(effectsBus);
  score.attach(ctx, musicBus, stingerBus);
  if (ctx.state === "suspended") void ctx.resume();
  loadEffects();
  return true;
}

function loadEffects() {
  if (!ctx || effectsLoading) return;
  effectsLoading = true;
  const c = ctx;
  const e = ext();
  for (const name of SCORE_EFFECTS) {
    void fetchFile(`${BASE}/fx/${name}.${e}`).then(async (data) => {
      if (!data) return;
      try { effects.set(name, await c.decodeAudioData(data)); } catch { /* the beep stands in */ }
    });
  }
}

// ---------- The music each page asks for ----------

type Want = { style: ScoreStyle; state: string; priority: number; seq: number };
const wants = new Map<number, Want>();
let ids = 0;
let seq = 0;

/** Plays what the most specific page part asks for: the highest priority, then the latest. */
function reconcile() {
  if (!ctx || !settings.on) return;
  let top: Want | null = null;
  for (const want of wants.values()) {
    if (!top || want.priority > top.priority || (want.priority === top.priority && want.seq > top.seq)) top = want;
  }
  if (!top) { score.stop(); return; }
  if (settings.music <= 0) { score.stop(); score.prepare(top.style); return; }
  score.play(top.style, top.state);
}

/**
 * Asks for a style's music in a state while the calling component is mounted. A run page asks at priority 0; a
 * world's own screen refines the state at priority 1.
 */
export function useScore(style: ScoreStyle | null, state: string, priority = 0) {
  const id = useRef(0);
  useEffect(() => {
    if (!style) return;
    const key = ++ids;
    id.current = key;
    wants.set(key, { style, state, priority, seq: ++seq });
    reconcile();
    return () => { wants.delete(key); reconcile(); };
    // The state follows in the effect below, so a new state does not remount the request.
  }, [style, priority]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const want = wants.get(id.current);
    if (!want || want.state === state) return;
    want.state = state;
    reconcile();
  }, [state]);
}

// ---------- Settings ----------

export function soundEnabled(): boolean {
  return settings.on;
}

export function useSound(): boolean {
  return useSyncExternalStore(subscribe, () => settings.on, () => false);
}

export function useSoundSettings(): SoundSettings {
  return useSyncExternalStore(subscribe, () => settings, () => settings);
}

export function setSoundEnabled(on: boolean) {
  settings = { ...settings, on, chosen: true };
  put(KEY, on ? "1" : "0");
  if (on) {
    if (ensure()) {
      if (ctx!.state === "suspended") void ctx!.resume();
      reconcile();
    }
  } else {
    score.stop();
    if (ctx && ctx.state === "running") void ctx.suspend();
  }
  emit();
}

export function setMusicVolume(level: number) {
  settings = { ...settings, music: Math.min(1, Math.max(0, level)) };
  put(MUSIC_KEY, String(settings.music));
  if (ctx && musicBus) musicBus.gain.setTargetAtTime(hidden() ? 0 : settings.music, ctx.currentTime, 0.05);
  reconcile();
  emit();
}

export function setEffectsVolume(level: number) {
  settings = { ...settings, effects: Math.min(1, Math.max(0, level)) };
  put(EFFECTS_KEY, String(settings.effects));
  if (ctx && effectsBus) effectsBus.gain.setTargetAtTime(settings.effects, ctx.currentTime, 0.05);
  emit();
}

/**
 * Whether a tap or key press turns sound on for a visitor who hasn't chosen yet. A sound control decides for
 * itself, and moving focus or closing something is not taken as a yes.
 */
export function firstTapStartsSound(current: Pick<SoundSettings, "chosen">, onSoundControl: boolean, key = ""): boolean {
  if (current.chosen || onSoundControl) return false;
  return !["Tab", "Escape", "Shift", "Control", "Alt", "Meta", "CapsLock"].includes(key);
}

/** "Not now" on the offer: sound stays off, and the offer does not come back. */
export function declineSound() {
  settings = { ...settings, on: false, chosen: true };
  put(KEY, "0");
  emit();
}

// ---------- Playing sounds ----------

/**
 * A stinger in the current world's key: on the beat while the music plays, at once otherwise. In a hidden tab
 * only "turn" plays, so a partner's move can still be heard.
 */
export function cue(name: string) {
  if (!settings.on || (hidden() && name !== "turn")) return;
  if (!ensure()) return;
  if (score.cue(name)) return;
  if (effects.has(name)) { play(effects.get(name)!, LEVELS.effect); return; }
  beep(name);
}

/** A shared effect: a seal, a page, steel, the weather. */
export function effect(name: string) {
  if (!settings.on || hidden() || !ensure()) return;
  const buf = effects.get(name);
  if (buf) play(buf, LEVELS.effect);
  else beep(name);
}

/** The sound of the player's own hand, before the chain has said anything: a tile, a latch, a piece lifted. */
export function touch(name: string) {
  if (!settings.on || hidden() || !ensure()) return;
  const buf = effects.get(name);
  if (buf) play(buf, LEVELS.touch);
  else beep("tick");
}

function play(buf: AudioBuffer, level: number) {
  if (!ctx || !effectsBus) return;
  if (ctx.state === "suspended") void ctx.resume();
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const g = ctx.createGain();
  g.gain.value = level;
  src.connect(g).connect(effectsBus);
  src.start();
}

// ---------- The fallback beeps ----------

export type CueSpec = { wave: OscillatorType; freq: number; duration: number; then?: { freq: number; at: number }; rise?: number };

export const beeps: Record<string, CueSpec> = {
  tick: { wave: "square", freq: 880, duration: 0.04 },
  lock: { wave: "triangle", freq: 520, duration: 0.12 },
  seal: { wave: "sine", freq: 523, duration: 0.6, then: { freq: 784, at: 0.18 } },
  handoff: { wave: "sine", freq: 220, duration: 0.9, rise: 3 },
  refuse: { wave: "sine", freq: 110, duration: 0.25 },
  finale: { wave: "triangle", freq: 262, duration: 2.4, rise: 2 },
  bank: { wave: "sine", freq: 392, duration: 0.45, then: { freq: 262, at: 0.16 } },
};

/** Which beep stands in for a sound whose file did not load. */
export function beepFor(name: string): keyof typeof beeps {
  if (name === "refuse" || name === "miss" || name === "fail") return "refuse";
  if (name === "turn" || name === "handoff") return "handoff";
  if (name === "win" || name === "harvest" || name.startsWith("win-")) return "finale";
  if (name === "bank" || name === "coins") return "bank";
  if (["tile", "latch", "lift", "earth", "quill", "page", "tick"].includes(name)) return "tick";
  if (name === "seal" || name === "door") return "seal";
  return "lock";
}

function beep(name: string) {
  if (!ctx || !effectsBus) return;
  const spec = beeps[beepFor(name)]!;
  const when = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = spec.wave;
  osc.frequency.setValueAtTime(spec.freq, when);
  if (spec.rise && spec.rise > 1) osc.frequency.exponentialRampToValueAtTime(spec.freq * spec.rise, when + spec.duration);
  if (spec.then) osc.frequency.setValueAtTime(spec.then.freq, when + spec.then.at);
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(0.13, when + Math.min(0.02, spec.duration / 3));
  gain.gain.exponentialRampToValueAtTime(0.0001, when + spec.duration);
  osc.connect(gain).connect(effectsBus);
  osc.start(when);
  osc.stop(when + spec.duration + 0.02);
}

// ---------- The browser ----------

if (typeof window !== "undefined") {
  // Audio may only start from a tap or a key. A visitor who hasn't chosen yet gets sound from their first one;
  // after that, the first one after sound is on starts it.
  const unlock = (event: Event) => {
    const target = event.target as { closest?: (selector: string) => unknown } | null;
    const key = event instanceof KeyboardEvent ? event.key : "";
    if (firstTapStartsSound(settings, Boolean(target?.closest?.("[data-sound-control]")), key)) {
      setSoundEnabled(true);
      return;
    }
    if (!settings.on) return;
    if (ensure()) {
      if (ctx!.state === "suspended") void ctx!.resume();
      reconcile();
    }
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
  // The music rests while the tab is hidden; the turn bell still plays.
  document.addEventListener("visibilitychange", () => {
    if (!ctx || !musicBus) return;
    musicBus.gain.setTargetAtTime(hidden() ? 0 : settings.music, ctx.currentTime, 0.15);
  });
}
