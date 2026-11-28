import gsap from "gsap";
import { CustomEase } from "gsap/CustomEase";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";

/**
 * Lantern Keeper motion system. Motion carries meaning: only progress, turns and trust move. Every animation runs
 * *from* an earlier state *to* the designed screen, so the resting markup is always the finished state and reduced
 * motion simply shows it.
 */

/** Durations in seconds */
export const D = {
  /** Switch throws, letters dropping, button presses */
  tick: 0.12,
  /** Hover, label swaps, small state flips */
  quick: 0.2,
  /** Default view change: a sheet rising, a room cross-fading */
  move: 0.32,
  /** A row or card arriving */
  arrive: 0.42,
  /** A flame kindling or guttering */
  kindle: 0.6,
  /** The handoff: the flame's flight between seats */
  handoff: 0.9,
  /** The one cinematic: the vault opening */
  cinematic: 2.4,
} as const;

/** Stagger between siblings, seconds */
export const S = {
  /** Words writing in */
  word: 0.035,
  /** Key tiles, fields */
  field: 0.06,
  /** Seats, track rooms, cards */
  row: 0.09,
  /** Lantern panes playing the signal */
  pane: 0.22,
} as const;

/** Named eases; cubic ones are mirrored as CSS variables in tokens.css */
export const EASES = {
  /** Things entering: fast start, long soft landing */
  arrive: "0.16, 1, 0.3, 1",
  /** State changes inside a view */
  settle: "0.22, 1, 0.36, 1",
  /** Things leaving */
  depart: "0.4, 0, 1, 1",
  /** The flame lifting and travelling */
  lift: "0.65, 0, 0.35, 1",
  /** A seal striking: overshoot in, quick settle */
  strike: "M0,0 C0.25,0.4 0.35,1.12 0.55,1.06 0.75,1 0.85,1 1,1",
  /** The one overshoot: the flame landing in the vault */
  land: "M0,0 C0.24,0 0.14,1.12 0.6,1.06 0.8,1.01 0.9,1 1,1",
} as const;

export type EaseName = keyof typeof EASES;
export const E = (name: EaseName) => `lk.${name}`;

let registered = false;
export function registerMotion() {
  if (registered || typeof window === "undefined") return;
  gsap.registerPlugin(CustomEase, MotionPathPlugin);
  for (const [name, def] of Object.entries(EASES)) {
    // CustomEase needs SVG path syntax with whole cubic segments: M0,0 C x1,y1 x2,y2 1,1
    const path = def.startsWith("M")
      ? def
      : (() => {
          const [x1, y1, x2, y2] = def.split(",").map((n) => n.trim());
          return `M0,0 C${x1},${y1} ${x2},${y2} 1,1`;
        })();
    CustomEase.create(`lk.${name}`, path);
  }
  registered = true;
}

/** What each motion becomes when the person asks for less */
export const REDUCED: { motion: string; becomes: string }[] = [
  { motion: "Seats, rooms and cards arriving", becomes: "Appear in place (150 ms fade)" },
  { motion: "The lantern playing the signal", becomes: "All panes lit at once" },
  { motion: "The handoff flight", becomes: "The flame cross-fades from one seat to the other" },
  { motion: "Seals striking", becomes: "Seal shown" },
  { motion: "The vault opening", becomes: "The open vault, at rest; no rotating rays" },
  { motion: "Flame flicker and breathing", becomes: "A still flame" },
  { motion: "Pending and chain-status pulses", becomes: "Unchanged (they're information, not decoration)" },
];

// ——— Helpers used by scenes. Each adds `from` motion to a timeline, ending on the markup's own state. ———

type Tl = gsap.core.Timeline;
type Pos = gsap.Position;

export function arrive(tl: Tl, targets: gsap.TweenTarget, at: Pos, vars: gsap.TweenVars = {}) {
  tl.from(targets, { opacity: 0, y: 14, duration: D.arrive, ease: E("arrive"), stagger: S.row, ...vars }, at);
}

export function fadeIn(tl: Tl, targets: gsap.TweenTarget, at: Pos, duration: number = D.move) {
  tl.fromTo(targets, { opacity: 0 }, { opacity: 1, duration, ease: E("settle") }, at);
}

export function strike(tl: Tl, targets: gsap.TweenTarget, at: Pos) {
  tl.from(targets, { scale: 1.3, opacity: 0, duration: D.quick + 0.04, ease: E("strike"), transformOrigin: "50% 50%" }, at);
}

export function kindle(tl: Tl, targets: gsap.TweenTarget, at: Pos) {
  tl.from(targets, { scale: 0.4, opacity: 0, duration: D.kindle, ease: E("arrive"), transformOrigin: "50% 90%" }, at);
}

/** Text written in word by word; the element's words must already be wrapped in .word spans */
export function writeWords(tl: Tl, targets: gsap.TweenTarget, at: Pos) {
  tl.from(targets, { opacity: 0, y: 4, duration: D.quick, ease: E("settle"), stagger: S.word }, at);
}

/** A number counts up to the value already in the element. Written through a setter so scrubbing stays correct. */
export function roll(tl: Tl, el: Element | null, from: number, at: Pos, pad = 3) {
  if (!el) return;
  const to = Number((el.textContent ?? "0").replace(/\D/g, ""));
  let current = to;
  const proxy = {
    get v() { return current; },
    set v(x: number) { current = x; el.textContent = String(Math.round(x)).padStart(pad, "0"); },
  };
  tl.fromTo(proxy, { v: from }, { v: to, duration: D.kindle, ease: E("settle") }, at);
}

/** Position of an element's centre inside a scene root, in unscaled stage pixels */
export function centreIn(el: Element, root: Element): { x: number; y: number } {
  const r = el.getBoundingClientRect();
  const base = root.getBoundingClientRect();
  const scale = base.width / (root as HTMLElement).offsetWidth || 1;
  return { x: (r.left + r.width / 2 - base.left) / scale, y: (r.top + r.height / 2 - base.top) / scale };
}

/**
 * The handoff: the flyer rests invisible at the scene's origin; it appears at `from`, flies a lifted arc to `to`,
 * and fades as the destination's own flame takes over. Coordinates come from centreIn().
 */
export function flyFlame(tl: Tl, flyer: Element | null, from: { x: number; y: number }, to: { x: number; y: number }, at: number, lift = 140) {
  if (!flyer) return;
  // Bulge perpendicular to the path: sideways into the room for vertical moves (seat to seat), upward otherwise
  const vx = to.x - from.x;
  const vy = to.y - from.y;
  const length = Math.hypot(vx, vy) || 1;
  let px = -vy / length;
  let py = vx / length;
  const vertical = Math.abs(vy) > Math.abs(vx);
  if ((vertical && px < 0) || (!vertical && py > 0)) { px = -px; py = -py; }
  const bulge = Math.min(lift, Math.max(60, length * 0.6));
  const mid = { x: (from.x + to.x) / 2 + px * bulge, y: (from.y + to.y) / 2 + py * bulge };
  // fromTo throughout: the flyer's resting state is invisible at the origin, so `from` would start from the wrong place
  tl.fromTo(flyer, { opacity: 0, x: from.x, y: from.y, scale: 0.7 }, { opacity: 1, scale: 1, duration: 0.18, ease: E("settle") }, at);
  tl.fromTo(flyer, { x: from.x, y: from.y }, { duration: D.handoff, ease: E("lift"), motionPath: { path: [from, mid, to], curviness: 1.3 }, immediateRender: false }, at + 0.08);
  tl.fromTo(flyer, { opacity: 1 }, { opacity: 0, scale: 0.6, duration: D.quick, ease: E("depart"), immediateRender: false }, at + 0.08 + D.handoff);
}
