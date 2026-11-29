import { gsap } from "gsap";
import { D, E, S, arrive, centreIn, flyFlame, kindle, registerMotion, roll, strike, writeWords } from "./motion";
import type { RoomType, World } from "../worlds/types";

/* Live choreography for the playable run. The same beats as the animatic, played when a chain read shows a change.
   Every tween animates *from* an earlier state, so the rendered markup is always the true end state. */

type Tl = gsap.core.Timeline;
export type Q = (selector: string) => Element[];

// Rooms differ by world (a lantern has cast light, a star chart doesn't), so missing targets are expected
gsap.config({ nullTargetWarn: false });

const holderFlames = ".seat-card.holds .seat-flame .baton";

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function query(root: HTMLElement): Q {
  return (selector) => Array.from(root.querySelectorAll(selector));
}

function anchor(q: Q, root: HTMLElement, name: string) {
  const el = q(`[data-anchor="${name}"]`)[0];
  return el ? centreIn(el, root) : null;
}

/** Holder anchors for a room. Rooms that either player may act in hand the baton to the track node instead. */
function holderAnchor(world: World, index: number): string {
  const room = world.rooms[index];
  if (!room) return `node-${world.rooms.length - 1}`;
  if (room.actor === "a") return "flame-a";
  if (room.actor === "b") return "flame-b";
  return `node-${index}`;
}

/** The run was just created: the same arrival as playEnter, then the token flies to Player B. */
export function playCreated(root: HTMLElement): Tl {
  registerMotion();
  const q = query(root);
  const tl = gsap.timeline();
  if (reducedMotion()) {
    tl.from(q(".room"), { opacity: 0, duration: D.quick });
    return tl;
  }
  arrive(tl, q(".seat-card"), 0);
  arrive(tl, q(".track-room"), 0.1, { stagger: S.field, y: 8 });
  tl.from(q(".room"), { opacity: 0, y: 12, duration: D.arrive, ease: E("arrive") }, 0.15);
  const end = anchor(q, root, "flame-b");
  const flyer = q("[data-fly]")[0] ?? null;
  if (end) flyFlame(tl, flyer, { x: Math.max(24, end.x - 220), y: Math.max(24, end.y - 80) }, end, 0.35, 80);
  kindle(tl, q(`${holderFlames}, .invite-light .baton`), 0.35 + D.handoff);
  return tl;
}

export function playEnter(root: HTMLElement): Tl {
  registerMotion();
  const q = query(root);
  const tl = gsap.timeline();
  if (reducedMotion()) {
    tl.from(q(".room"), { opacity: 0, duration: D.quick });
    return tl;
  }
  arrive(tl, q(".seat-card"), 0);
  arrive(tl, q(".track-room"), 0.1, { stagger: S.field, y: 8 });
  tl.from(q(".room"), { opacity: 0, y: 12, duration: D.arrive, ease: E("arrive") }, 0.15);
  kindle(tl, q(holderFlames), 0.45);
  return tl;
}

/** A step was sealed: from the room at `from` to the room at `to` (to === rooms.length means complete). */
export function playTransition(root: HTMLElement, world: World, from: number, to: number, move?: { fromType?: RoomType | "complete"; toType?: RoomType | "complete"; fromActor?: string; toActor?: string; floorChange?: boolean }): Tl {
  registerMotion();
  const q = query(root);
  const tl = gsap.timeline();
  const toType = move?.toType ?? ((to < world.rooms.length ? world.rooms[to]!.type : "complete") as RoomType | "complete");

  strike(tl, q(".seal-toast"), 0);
  if (reducedMotion()) {
    tl.from(q(".room"), { opacity: 0, duration: D.quick }, 0);
    return tl;
  }
  strike(tl, q(`[data-anchor="node-${from}"] .seal-glyph`), 0.08);

  // The world's one cinematic: the finale opening
  if (toType === "guest") {
    if (world.playFinale) world.playFinale({
      from: (target, vars, position) => { tl.from(target as gsap.TweenTarget, vars, position); },
      fromTo: (target, fromVars, toVars, position) => { tl.fromTo(target as gsap.TweenTarget, fromVars, toVars, position); },
    }, q, 0.15);
    else tl.from(q(".vault-stage"), { opacity: 0, scale: 0.96, duration: D.arrive, ease: E("arrive") }, 0.15);
    arrive(tl, q(".vault-copy > *"), 1.7, { stagger: S.row });
    tl.from(q(".action-bar"), { opacity: 0, duration: D.move, ease: E("settle") }, 2.1);
    return tl;
  }

  if (toType === "complete") {
    tl.from(q(".room--epilogue"), { filter: "brightness(0.45)", duration: D.kindle, ease: E("settle") }, 0);
    kindle(tl, q(".epilogue-flame"), 0.1);
    arrive(tl, q(".epilogue-stage .room-kicker, .epilogue-stage .room-title"), 0.3, { y: 8 });
    writeWords(tl, q(".word"), 0.6);
    arrive(tl, q(".epilogue-credit, .epilogue-summary"), 1.35, { y: 6 });
    return tl;
  }

  if (move?.floorChange) {
    tl.from(q(".room"), { y: 24, opacity: 0, duration: D.move, ease: E("settle") }, 0);
  }

  // The handoff: the baton leaves the last holder and settles with the next
  const startName = move?.fromActor === "a" ? "flame-a" : move?.fromActor === "b" ? "flame-b" : holderAnchor(world, from);
  const endName = move?.toActor === "a" ? "flame-a" : move?.toActor === "b" ? "flame-b" : move?.toActor ? `node-${Math.min(to, 4)}` : holderAnchor(world, to);
  const start = anchor(q, root, startName);
  const end = anchor(q, root, endName);
  const flyer = q("[data-fly]")[0] ?? null;
  const toEither = move?.toActor ? move.toActor === "either" || move.toActor === "guest" : world.rooms[to]?.actor === "either";
  if (start && end) flyFlame(tl, flyer, start, end, 0.25, toEither ? 60 : 140);
  kindle(tl, q(holderFlames), 0.25 + D.handoff);

  tl.from(q(".room-header"), { opacity: 0, duration: D.move, ease: E("settle") }, 0.3);
  if (toType === "code") {
    tl.from(q(".signal-stage"), { opacity: 0, duration: D.move, ease: E("settle") }, 0.3);
    // The clue lights one part at a time once the baton arrives
    tl.from(q(".signal-stage .is-lit"), { filter: "brightness(0.2) saturate(0)", duration: D.move, ease: E("arrive"), stagger: S.pane }, 0.25 + D.handoff);
    tl.from(q(".cast-light i"), { opacity: 0, duration: D.arrive, ease: E("arrive"), stagger: S.pane }, 0.3 + D.handoff);
    arrive(tl, q(".key-tile"), 0.4 + D.handoff + S.pane * 4, { stagger: S.field, y: 6 });
  } else if (toType === "sequence") {
    tl.from(q(".order-plate"), { rotationX: 90, opacity: 0, transformPerspective: 400, duration: D.quick, ease: E("settle"), stagger: S.row }, 0.4);
    tl.from(q(".switch-bank"), { y: 10, opacity: 0, duration: D.move, ease: E("arrive") }, 0.8);
  } else if (toType === "finale") {
    tl.from(q(".ladder-pip.is-banked, .ladder-pip.is-cleared"), { opacity: 0, duration: D.quick, ease: E("settle"), stagger: S.row }, 0);
    tl.from(q(".vault-stage"), { opacity: 0, duration: D.move, ease: E("settle") }, D.handoff);
  } else if (!move?.floorChange) {
    // One fade per tween target: a second `from` on .room would take the first's 0 as its end.
    tl.from(q(".room"), { opacity: 0, duration: D.move, ease: E("settle") }, 0.3);
  }
  return tl;
}

/** A run ended: the flames dim to the failed state. No shake. */
export function playFailed(root: HTMLElement): Tl {
  registerMotion();
  const q = query(root);
  const tl = gsap.timeline();
  if (reducedMotion()) return tl;
  tl.from(q(".seat-flame .baton"), { opacity: 1, duration: D.kindle, ease: E("settle") }, 0);
  const num = q(".tries-num")[0] ?? null;
  if (num) {
    const to = Number(num.textContent ?? "");
    if (Number.isFinite(to)) roll(tl, num, to + 1, 0, 1);
  }
  return tl;
}
export function playRejected(root: HTMLElement): Tl {
  registerMotion();
  const q = query(root);
  const tl = gsap.timeline();
  if (reducedMotion()) {
    tl.from(q(".reject-note"), { opacity: 0, duration: D.quick });
    return tl;
  }
  const flame = q(holderFlames);
  tl.fromTo(flame, { scale: 1, filter: "none" }, { scale: 0.6, filter: "saturate(0.5) brightness(0.8)", duration: D.move, ease: E("settle") }, 0);
  tl.fromTo(flame, { scale: 0.6, filter: "saturate(0.5) brightness(0.8)" }, { scale: 1, filter: "none", duration: D.move, ease: E("settle"), immediateRender: false }, D.move);
  tl.fromTo(q(".slots, .switch-bank"), { x: 0 }, { keyframes: { x: [-4, 4, -3, 3, 0] }, duration: D.quick, ease: "none" }, 0);
  tl.from(q(".reject-note"), { y: 10, opacity: 0, duration: D.quick, ease: E("arrive") }, 0.1);
  return tl;
}
