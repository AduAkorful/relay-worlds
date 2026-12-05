// How a move plays out on the board, once the chain has it. There are two ways to see it:
//   quick   a slide of about 0.17 s; a taken piece fades as the taker lands. Chess-site speed.
//   battle  every capture is a short fight (about 1.1 s), adapted from the approved playtest:
//           the taker charges, the defender strikes first, the taker answers in its own style
//           and wins with its finishing blow, and the taken piece shatters.
//             pawn    spearman: jabs, finishes with a thrust that pierces
//             knight  brawler: rears, finishes by leaping and stamping down
//             bishop  fencer: parries blade on blade, finishes with a crossing slash
//             rook    fortress: blows glance off, finishes with a ram that shakes the board
//             queen   dancer: spins clear, finishes with a sweeping spin
//             king    heavy: blocks, finishes with an overhead blow
// The board stays usable while a fight plays: the next player's clock is already running.
// With reduced motion, pieces jump to their squares and nothing moves.

import type { PieceKind } from "./pieces";
import { underdog } from "./voices";

export type FightPlan = {
  /** Squares as the board draws them: 0 is the top-left cell, 63 the bottom-right. */
  from: number;
  to: number;
  attacker: PieceKind;
  /** The piece taken, if any, and the cell it stood on (en passant takes beside the target). */
  victim?: { kind: PieceKind; at: number };
  /** A castle's rook, which walks with the king. */
  rook?: { from: number; to: number };
};

/** The moments of a capture that make a sound. */
export type FightMode = "battle" | "quick" | "reduced";

export type Beat = "approach" | "strike" | "answer" | "upset" | "finish" | "fall";

/** The effect a beat of this capture plays: each piece answers and finishes in its own way. */
export function fightSound(beat: Beat, plan: FightPlan): string {
  if (beat === "approach") return plan.attacker === "n" ? "fight-gallop" : "fight-charge";
  // A blade rings on steel, and thuds against the tower.
  if (beat === "strike") return plan.victim?.kind === "r" ? "fight-strike-stone" : "fight-strike";
  if (beat === "answer" || beat === "finish") return `fight-${beat}-${plan.attacker}`;
  return `fight-${beat}`;
}

const PARRIES: Partial<Record<PieceKind, true>> = { p: true, b: true, r: true, k: true };

type El = HTMLElement;

function cell(board: El): number {
  return board.clientWidth / 8;
}

function offset(board: El, from: number, to: number, share = 1): [number, number] {
  const size = cell(board);
  return [((to % 8) - (from % 8)) * size * share, (Math.floor(to / 8) - Math.floor(from / 8)) * size * share];
}

const slot = (board: El, at: number) => board.querySelector<El>(`.duel-slot[data-cell="${at}"]`);
const lift = (el: El | null) => el?.querySelector<El>(".duel-lift") ?? null;

function go(el: Element | null, frames: Keyframe[], ms: number, easing = "cubic-bezier(.3,.7,.3,1)", delay = 0): Promise<void> {
  if (!el || typeof (el as El).animate !== "function") return Promise.resolve();
  return el.animate(frames, { duration: ms, easing, fill: "forwards", delay }).finished.then(() => undefined, () => undefined);
}

function centre(board: El, at: number): [number, number] {
  const size = cell(board);
  return [(at % 8) * size + size / 2, Math.floor(at / 8) * size + size / 2];
}

/** One effect on the board's top layer. It removes itself when its animation ends. */
function fx(board: El, kind: string, x: number, y: number, size: number, frames: Keyframe[], ms: number, extra: Partial<CSSStyleDeclaration> = {}, easing = "cubic-bezier(.2,.7,.3,1)"): Promise<void> {
  const el = document.createElement("div");
  el.className = `duel-fx duel-fx--${kind}`;
  Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${size}px`, height: `${size}px`, ...extra });
  board.appendChild(el);
  return go(el, frames, ms, easing).then(() => el.remove());
}

const centred = (more = "") => `translate(-50%, -50%) ${more}`;

function spark(board: El, x: number, y: number) {
  const size = cell(board) * 0.7;
  void fx(board, "spark", x, y, size, [{ transform: centred("scale(.3) rotate(0deg)"), opacity: 1 }, { transform: centred("scale(1.35) rotate(40deg)"), opacity: 0 }], 280);
}

function flash(board: El, x: number, y: number, scale = 1) {
  const size = cell(board) * 1.2 * scale;
  void fx(board, "flash", x, y, size, [{ transform: centred("scale(.2)"), opacity: 1 }, { transform: centred("scale(1.5)"), opacity: 0 }], 300);
}

function ring(board: El, x: number, y: number, kind: "shock" | "dust" = "shock") {
  const size = cell(board) * (kind === "shock" ? 1.1 : 0.9);
  void fx(board, kind, x, y, size, [{ transform: centred("scale(.3)"), opacity: 0.95 }, { transform: centred(`scale(${kind === "shock" ? 2.6 : 1.9})`), opacity: 0 }], kind === "shock" ? 460 : 380, {}, "cubic-bezier(.1,.6,.3,1)");
}

/** A blade's streak across the board, at `angle` degrees, centred on (x, y). */
function slash(board: El, x: number, y: number, angle: number, length = 1.3) {
  const size = cell(board) * length;
  void fx(board, "slash", x, y, size, [
    { transform: centred(`rotate(${angle}deg) scaleX(0)`), opacity: 1 },
    { transform: centred(`rotate(${angle}deg) scaleX(1)`), opacity: 1, offset: 0.45 },
    { transform: centred(`rotate(${angle}deg) scaleX(1.1)`), opacity: 0 },
  ], 260, { height: `${Math.max(3, cell(board) * 0.06)}px` });
}

/** The queen's spin: a bright arc sweeping once around her. */
function sweep(board: El, x: number, y: number) {
  const size = cell(board) * 1.5;
  void fx(board, "sweep", x, y, size, [{ transform: centred("rotate(0deg) scale(.7)"), opacity: 1 }, { transform: centred("rotate(400deg) scale(1.15)"), opacity: 0 }], 360);
}

/** Splinters of the taken piece, thrown away from the blow. */
function shards(board: El, x: number, y: number, army: string, toward: [number, number]) {
  const size = cell(board);
  const [tx, ty] = toward;
  const base = Math.atan2(ty, tx);
  for (let i = 0; i < 9; i += 1) {
    const angle = base + (i - 4) * 0.33;
    const reach = size * (0.55 + ((i * 37) % 10) / 14);
    const spin = ((i * 53) % 360) - 180;
    void fx(board, `shard is-${army}`, x, y, size * (0.1 + ((i * 7) % 5) / 40), [
      { transform: centred("translate(0, 0) rotate(0deg)"), opacity: 1 },
      { transform: centred(`translate(${Math.cos(angle) * reach}px, ${Math.sin(angle) * reach}px) rotate(${spin}deg)`), opacity: 0 },
    ], 460 + (i % 3) * 60, {}, "cubic-bezier(.15,.7,.4,1)");
  }
}

/** The taken piece breaks in two along the blow, and the halves fall apart. */
function shatter(board: El, victim: El | null, at: number, toward: [number, number], angle: number): Promise<void> {
  const piece = lift(victim);
  if (!piece || typeof piece.cloneNode !== "function") return go(piece, [{ opacity: 1 }, { opacity: 0 }], 200);
  const size = cell(board);
  const [tx, ty] = toward;
  const halves = [0, 1].map((side) => {
    const el = document.createElement("div");
    el.className = "duel-fx duel-fx--half";
    Object.assign(el.style, { left: `${(at % 8) * size}px`, top: `${Math.floor(at / 8) * size}px`, width: `${size}px`, height: `${size}px`, clipPath: side ? `polygon(55% 0, 100% 0, 100% 100%, 40% 100%)` : `polygon(0 0, 55% 0, 40% 100%, 0 100%)` });
    el.appendChild(piece.cloneNode(true));
    board.appendChild(el);
    return el;
  });
  piece.style.opacity = "0";
  const perp: [number, number] = [-ty, tx];
  return Promise.all(halves.map((el, side) => {
    const sign = side ? 1 : -1;
    const dx = (tx * 0.35 + perp[0] * 0.25 * sign) * size;
    const dy = (ty * 0.35 + perp[1] * 0.25 * sign) * size + size * 0.2;
    return go(el, [
      { transform: "translate(0, 0) rotate(0deg)", opacity: 1 },
      { transform: `translate(${dx * 0.4}px, ${dy * 0.2}px) rotate(${sign * 10 + angle * 0.02}deg)`, opacity: 1, offset: 0.35 },
      { transform: `translate(${dx}px, ${dy}px) rotate(${sign * 38}deg)`, opacity: 0 },
    ], 420, "cubic-bezier(.3,0,.8,.6)").then(() => el.remove());
  })).then(() => undefined);
}

function shake(board: El, strength = 1) {
  const d = 5 * strength;
  void go(board, [
    { transform: "translate(0, 0)" }, { transform: `translate(${d}px, ${-d * 0.6}px)` }, { transform: `translate(${-d * 0.8}px, ${d * 0.5}px)` },
    { transform: `translate(${d * 0.5}px, ${d * 0.3}px)` }, { transform: "translate(0, 0)" },
  ], 220, "linear");
}

/** Clears what a move left on the pieces and the board, before React draws the new position. */
export function settle(board: El) {
  for (const el of board.querySelectorAll<Element>(".duel-slot, .duel-lift")) {
    for (const animation of el.getAnimations()) animation.cancel();
    (el as El).style.opacity = "";
  }
  for (const animation of board.getAnimations?.() ?? []) animation.cancel();
  for (const el of board.querySelectorAll<Element>(".duel-fx")) el.remove();
}

/**
 * Plays one move. Resolves when the mover stands on its new square, so the page can draw
 * the position the chain reported. `sound` is told each effect of a battle capture as its
 * beat starts, so the ear matches the eye; quick moves leave their sound to the page.
 */
export async function playMove(board: El, plan: FightPlan, mode: FightMode, sound?: (name: string) => void): Promise<void> {
  const beat = (name: Beat) => { if (plan.victim && mode !== "quick") sound?.(fightSound(name, plan)); };
  const a = slot(board, plan.from);
  if (!a) return;
  if (mode === "reduced") { beat("finish"); return; }
  const size = cell(board);
  const [dx, dy] = offset(board, plan.from, plan.to);
  const at = (share: number) => {
    const [x, y] = offset(board, plan.from, plan.to, share);
    return `translate(${x}px, ${y}px)`;
  };
  const home = "translate(0, 0)";
  const there = `translate(${dx}px, ${dy}px)`;
  const v = plan.victim ? slot(board, plan.victim.at) : null;

  const rookMove = (ms: number) => {
    if (!plan.rook) return Promise.resolve();
    const [rx, ry] = offset(board, plan.rook.from, plan.rook.to);
    return go(slot(board, plan.rook.from), [{ transform: home }, { transform: `translate(${rx}px, ${ry}px)` }], ms, "cubic-bezier(.25,.8,.25,1)");
  };

  if (mode === "quick" || !plan.victim) {
    const ms = mode === "quick" ? 170 : 230;
    const hop = plan.attacker === "n" ? 1.22 : 1.08;
    await Promise.all([
      go(a, [{ transform: home }, { transform: there }], ms, "cubic-bezier(.25,.8,.25,1)"),
      go(lift(a), [{ transform: "scale(1)" }, { transform: `scale(${hop})`, offset: 0.5 }, { transform: "scale(1)" }], ms),
      go(lift(v), [{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(.6)" }], 130, "ease-out", ms * 0.6),
      rookMove(ms),
    ]);
    return;
  }

  const victim = plan.victim;
  const [vx, vy] = centre(board, victim.at);
  const dist = Math.hypot(dx, dy) || 1;
  const toward: [number, number] = [dx / dist, dy / dist];
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const contact = (share: number): [number, number] => {
    const [ax, ay] = centre(board, plan.from);
    return [ax + dx * share, ay + dy * share];
  };

  // 1. The charge, to just short of the victim. The taker rises off the board as it comes.
  beat("approach");
  await Promise.all([
    go(a, [{ transform: home }, { transform: at(0.62) }], 240, "cubic-bezier(.5,0,.2,1)"),
    go(lift(a), [{ transform: "scale(1)" }, { transform: `scale(${plan.attacker === "n" ? 1.38 : 1.16})`, offset: 0.55 }, { transform: "scale(1.12)" }], 240),
  ]);

  // 2. The defender sees it coming and strikes first.
  beat("strike");
  const [cx, cy] = contact(0.8);
  slash(board, cx, cy, angle + 90 + 25, 0.9);
  spark(board, cx, cy);
  await Promise.all([
    go(v, [{ transform: home }, { transform: `translate(${-toward[0] * size * 0.16}px, ${-toward[1] * size * 0.16}px)` }, { transform: home }], 170, "cubic-bezier(.3,0,.3,1)"),
    go(a, [{ transform: at(0.62) }, { transform: at(0.55) }, { transform: at(0.62) }], 170),
  ]);

  // 3. The taker answers in its own style.
  beat("answer");
  const answers: Record<PieceKind, () => Promise<unknown>> = {
    p: () => go(a, [{ transform: at(0.62) }, { transform: at(0.74) }, { transform: at(0.62) }], 170),
    n: () => go(lift(a), [{ transform: "scale(1.12) rotate(0deg)" }, { transform: `scale(1.3) rotate(${toward[0] >= 0 ? -14 : 14}deg)` }, { transform: "scale(1.12) rotate(0deg)" }], 180),
    b: () => { slash(board, cx, cy, angle - 90 - 30, 1); spark(board, cx, cy); return go(lift(a), [{ transform: "scale(1.12) rotate(0deg)" }, { transform: "scale(1.12) rotate(-18deg)" }, { transform: "scale(1.12) rotate(0deg)" }], 170); },
    r: () => go(v, [{ transform: home }, { transform: `translate(${toward[0] * 5}px, ${toward[1] * 5}px)` }, { transform: home }], 150),
    q: () => go(lift(a), [{ transform: "scale(1.12) rotate(0deg)" }, { transform: "scale(1.12) rotate(360deg)" }], 200),
    k: () => go(lift(a), [{ transform: "scale(1.12)" }, { transform: "scale(1.24)" }, { transform: "scale(1.12)" }], 170),
  };
  await answers[plan.attacker]();
  if (PARRIES[plan.attacker]) spark(board, cx, cy);

  // 4. An upset: the smaller piece takes a hit and nearly falls first.
  if (underdog(plan.attacker, victim.kind)) {
    beat("upset");
    flash(board, cx, cy, 0.6);
    await Promise.all([
      go(a, [{ transform: at(0.62) }, { transform: at(0.4) }, { transform: at(0.62) }], 240, "cubic-bezier(.2,.8,.3,1)"),
      go(lift(a), [{ transform: "scale(1.12) rotate(0deg)" }, { transform: `scale(1.05) rotate(${toward[0] >= 0 ? 22 : -22}deg)` }, { transform: "scale(1.12) rotate(0deg)" }], 240),
    ]);
  }

  // 5. The finishing blow, each in its style.
  beat("finish");
  const finishes: Record<PieceKind, () => Promise<unknown>> = {
    p: () => { slash(board, vx, vy, angle, 1.1); return go(a, [{ transform: at(0.62) }, { transform: at(0.9) }], 160, "cubic-bezier(.6,0,1,.6)"); },
    n: () => go(lift(a), [{ transform: "scale(1.12)" }, { transform: "scale(1.5)", offset: 0.55 }, { transform: "scale(1)" }], 230, "cubic-bezier(.5,0,.9,.4)")
      .then(() => { ring(board, vx, vy, "dust"); shake(board, 0.7); }),
    b: () => { slash(board, vx, vy, 45, 1.25); setTimeout(() => slash(board, vx, vy, -45, 1.25), 90); return go(a, [{ transform: at(0.62) }, { transform: at(0.78) }], 200); },
    r: () => go(a, [{ transform: at(0.62) }, { transform: at(0.96) }], 150, "cubic-bezier(.7,0,1,.5)").then(() => { ring(board, vx, vy); shake(board, 1.3); }),
    q: () => { sweep(board, vx, vy); return go(lift(a), [{ transform: "scale(1.12) rotate(0deg)" }, { transform: "scale(1.2) rotate(360deg)" }], 260); },
    k: () => go(lift(a), [{ transform: "scale(1.12)" }, { transform: "scale(1.45)", offset: 0.5 }, { transform: "scale(.95)" }], 240, "cubic-bezier(.5,0,.9,.4)")
      .then(() => { ring(board, vx, vy); shake(board, 1.1); }),
  };
  await finishes[plan.attacker]();
  flash(board, vx, vy);

  // 6. The fall: the taken piece shatters, and 7. the taker lands on the square.
  beat("fall");
  shards(board, vx, vy, v?.dataset.army ?? "dusk", toward);
  await Promise.all([
    shatter(board, v, victim.at, toward, angle),
    go(a, [{ transform: at(0.8) }, { transform: there }], 180, "cubic-bezier(.2,.8,.3,1)"),
    go(lift(a), [{ transform: "scale(1.1)" }, { transform: "scale(1)" }], 180),
    rookMove(200),
  ]);
}
