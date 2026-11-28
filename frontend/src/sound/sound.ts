import { useSyncExternalStore } from "react";

export type Cue = "tick" | "lock" | "seal" | "handoff" | "refuse" | "finale" | "bank";

export type CueSpec = {
  wave: OscillatorType;
  freq: number;
  duration: number;
  then?: { freq: number; at: number };
  rise?: number;
};

const KEY = "relay-worlds:sound";

export const cues: Record<Cue, CueSpec> = {
  tick: { wave: "square", freq: 880, duration: 0.04 },
  lock: { wave: "triangle", freq: 520, duration: 0.12 },
  seal: { wave: "sine", freq: 523, duration: 0.6, then: { freq: 784, at: 0.18 } },
  handoff: { wave: "sine", freq: 220, duration: 0.9, rise: 3 },
  refuse: { wave: "sine", freq: 110, duration: 0.25 },
  finale: { wave: "triangle", freq: 262, duration: 2.4, rise: 2 },
  bank: { wave: "sine", freq: 392, duration: 0.45, then: { freq: 262, at: 0.16 } },
};

function readOn(): boolean {
  try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
}

const listeners = new Set<() => void>();
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let armed = false;

function emit() {
  listeners.forEach((listener) => listener());
}

function ensure() {
  if (ctx || !readOn()) return;
  const Context = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Context) return;
  ctx = new Context();
  master = ctx.createGain();
  master.gain.value = 0.126;
  master.connect(ctx.destination);
  if (ctx.state === "suspended") void ctx.resume();
}

function arm() {
  if (armed || !readOn()) return;
  armed = true;
  const start = () => {
    ensure();
    window.removeEventListener("pointerdown", start);
    window.removeEventListener("keydown", start);
  };
  window.addEventListener("pointerdown", start);
  window.addEventListener("keydown", start);
}

if (typeof window !== "undefined") arm();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function soundEnabled(): boolean {
  return readOn();
}

export function setSoundEnabled(on: boolean) {
  try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* the button still flips for this render */ }
  if (on) {
    armed = false;
    ensure();
  }
  emit();
}

export function useSound(): boolean {
  return useSyncExternalStore(subscribe, soundEnabled, () => false);
}

function tone(spec: CueSpec, when: number) {
  if (!ctx || !master) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = spec.wave;
  osc.frequency.setValueAtTime(spec.freq, when);
  if (spec.rise && spec.rise > 1) osc.frequency.exponentialRampToValueAtTime(spec.freq * spec.rise, when + spec.duration);
  if (spec.then) osc.frequency.setValueAtTime(spec.then.freq, when + spec.then.at);
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(1, when + Math.min(0.02, spec.duration / 3));
  gain.gain.exponentialRampToValueAtTime(0.0001, when + spec.duration);
  osc.connect(gain);
  gain.connect(master);
  osc.start(when);
  osc.stop(when + spec.duration + 0.02);
}

/** A sealed step. The cinematic cue belongs to the guest room; the swell belongs to a handoff. */
export function playStepCue(toType: string) {
  playCue("seal");
  if (toType === "guest") playCue("finale");
  else if (toType !== "complete") playCue("handoff");
}

export function playCue(cue: Cue, spec?: CueSpec) {
  if (!readOn() || document.hidden) return;
  ensure();
  if (!ctx || !master) return;
  tone(spec ?? cues[cue], ctx.currentTime);
}
