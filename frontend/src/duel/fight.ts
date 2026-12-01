// Weapons turn inside the figure's own drawing, which Dusk mirrors, so their angles need no
// facing. The stand around a figure is not mirrored, so its leans take the facing.
// Every move plays out once the chain has it. Adapted from the approved playtest: each piece
// fights its own way, the defender strikes first, and the attacker answers in its style and wins.
//   pawn    spearman: jabs, parries on the haft, finishes with a thrust
//   knight  brawler: rears, sidesteps, finishes with a stomp from above
//   bishop  fencer: parries blade on blade, finishes with a crossing slash
//   rook    fortress: blows glance off its stone, finishes with a ram that throws
//   queen   dancer: spins clear, finishes with a sweeping spin
//   king    heavy: blocks with the mace, finishes with an overhead blow
// A plain move takes about 0.4 s and a capture about 1.6 s, because the next
// player's clock is already running. The board stays usable while a fight plays.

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
const stand = (el: El | null) => el?.querySelector<El>(".duel-stand") ?? null;
const weapon = (el: El | null) => el?.querySelector<SVGGElement>(".wpn") ?? null;

function go(el: Element | null, frames: Keyframe[], ms: number, easing = "cubic-bezier(.3,.7,.3,1)"): Promise<void> {
  if (!el) return Promise.resolve();
  return el.animate(frames, { duration: ms, easing, fill: "forwards" }).finished.then(() => undefined, () => undefined);
}

/** Which way a figure faces on screen: Dawn's art faces right, Dusk's is mirrored. */
function faceOf(el: El | null): 1 | -1 {
  return el?.dataset.army === "dusk" ? -1 : 1;
}

function spark(board: El, x: number, y: number) {
  const s = document.createElement("div");
  s.className = "duel-spark";
  s.style.left = `${x}px`;
  s.style.top = `${y}px`;
  board.appendChild(s);
  void go(s, [{ transform: "translate(-50%, -50%) scale(.3)", opacity: 1 }, { transform: "translate(-50%, -50%) scale(1.4)", opacity: 0 }], 300).then(() => s.remove());
}

function centre(board: El, at: number): [number, number] {
  const size = cell(board);
  return [(at % 8) * size + size / 2, Math.floor(at / 8) * size + size * 0.25];
}

/** Clears what a fight left on the figures, before React draws the new position. */
export function settle(board: El) {
  for (const el of board.querySelectorAll<Element>(".duel-slot, .duel-stand, .wpn")) {
    for (const animation of el.getAnimations()) animation.cancel();
  }
}

/**
 * Plays one move. Resolves when the attacker stands on its new square, so the page can
 * draw the position the chain reported. With reduced motion it is a short fade.
 * `sound` is told each effect of a capture as its beat starts, so the ear matches the eye.
 */
export async function playMove(board: El, plan: FightPlan, reduced: boolean, sound?: (name: string) => void): Promise<void> {
  const beat = (name: Beat) => { if (plan.victim) sound?.(fightSound(name, plan)); };
  const a = slot(board, plan.from);
  if (!a) return;
  const [dx, dy] = offset(board, plan.from, plan.to);
  const at = (share: number) => {
    const [x, y] = offset(board, plan.from, plan.to, share);
    return `translate(${x}px, ${y}px)`;
  };
  if (reduced) {
    beat("finish");
    const v = plan.victim ? slot(board, plan.victim.at) : null;
    await Promise.all([go(a, [{ opacity: 1 }, { opacity: 0.2, offset: 0.5, transform: "translate(0, 0)" }, { opacity: 1, transform: `translate(${dx}px, ${dy}px)` }], 240, "linear"), go(v, [{ opacity: 1 }, { opacity: 0 }], 240, "linear")]);
    return;
  }

  const rookMove = plan.rook ? (() => {
    const r = slot(board, plan.rook.from);
    const [rx, ry] = offset(board, plan.rook.from, plan.rook.to);
    return go(r, [{ transform: "translate(0, 0)" }, { transform: `translate(${rx}px, ${ry}px)` }], 400, "cubic-bezier(.45,0,.25,1)");
  })() : Promise.resolve();

  if (!plan.victim) {
    // A plain move: the knight arcs, everyone else walks.
    const lift = plan.attacker === "n" ? [{ transform: "translateY(0)" }, { transform: `translateY(${-cell(board) * 0.6}px)`, offset: 0.5 }, { transform: "translateY(0)" }] : null;
    await Promise.all([
      go(a, [{ transform: "translate(0, 0)" }, { transform: `translate(${dx}px, ${dy}px)` }], 400, "cubic-bezier(.45,0,.25,1)"),
      lift ? go(stand(a), lift, 400) : Promise.resolve(),
      rookMove,
    ]);
    return;
  }

  const v = slot(board, plan.victim.at);
  const faceA = faceOf(a);
  const faceV = faceOf(v);
  const wa = weapon(a);
  const wv = weapon(v);
  const toward = Math.sign(dx) || faceA;

  // 1. Approach, to just short of the victim.
  beat("approach");
  await Promise.all([
    go(a, [{ transform: "translate(0, 0)" }, { transform: at(0.68) }], 330, "cubic-bezier(.4,0,.2,1)"),
    plan.attacker === "n" ? go(stand(a), [{ transform: "translateY(0)" }, { transform: `translateY(${-cell(board) * 0.5}px)`, offset: 0.5 }, { transform: "translateY(0)" }], 330) : Promise.resolve(),
  ]);

  // 2. The defender sees it coming and strikes first.
  beat("strike");
  await (wv
    ? go(wv, [{ transform: "rotate(0deg)" }, { transform: `rotate(-40deg)` }, { transform: `rotate(25deg)` }], 190)
    : go(stand(v), [{ transform: "rotate(0deg)" }, { transform: `rotate(${-12 * faceV}deg) translateX(${8 * -toward}px)` }], 190));

  // 3. The attacker answers in its own style.
  const [mx, my] = centre(board, plan.to);
  beat("answer");
  if (plan.attacker === "n") await go(stand(a), [{ transform: "translateX(0)" }, { transform: `translate(${-12 * toward}px, -6px)` }, { transform: "translateX(0)" }], 180);
  else if (plan.attacker === "q") await go(stand(a), [{ transform: "rotateY(0deg)" }, { transform: "rotateY(360deg)" }], 200);
  else if (plan.attacker === "r") await go(stand(v), [{ transform: "translateX(0)" }, { transform: `translateX(${6 * toward}px)` }, { transform: "translateX(0)" }], 160);
  else await (wa ? go(wa, [{ transform: "rotate(0deg)" }, { transform: "rotate(-30deg)" }], 160) : go(stand(a), [{ transform: "rotate(0deg)" }, { transform: `rotate(-12deg)` }], 160));
  if (PARRIES[plan.attacker]) spark(board, mx - (cell(board) * 0.3 * toward), my);

  // 4. An upset: the smaller piece takes a hit and nearly falls first.
  if (underdog(plan.attacker, plan.victim.kind)) {
    beat("upset");
    await go(stand(a), [{ transform: "rotate(0deg)" }, { transform: `rotate(${-16 * faceA}deg) translateX(${-10 * toward}px)` }, { transform: "rotate(0deg)" }], 260);
  }

  // 5. The finishing blow, each in its style; 6. the fall, overlapping the last of it.
  beat("finish");
  const finish = (() => {
    switch (plan.attacker) {
      case "p": return go(a, [{ transform: at(0.68) }, { transform: at(0.86) }], 200);
      case "n": return go(stand(a), [{ transform: "translateY(0)" }, { transform: `translateY(${-cell(board) * 0.45}px)` }, { transform: "translateY(0)" }], 240, "cubic-bezier(.5,0,.9,.4)");
      case "b": return wa ? go(wa, [{ transform: `rotate(-30deg)` }, { transform: `rotate(70deg)` }], 200) : Promise.resolve();
      case "r": return go(a, [{ transform: at(0.68) }, { transform: at(0.95) }], 170, "cubic-bezier(.6,0,1,.6)");
      case "q": return wa ? go(wa, [{ transform: "rotate(0deg)" }, { transform: `rotate(360deg)` }], 260) : Promise.resolve();
      case "k": return wa ? go(wa, [{ transform: `rotate(-30deg)` }, { transform: `rotate(-95deg)`, offset: 0.4 }, { transform: `rotate(55deg)` }], 260) : Promise.resolve();
    }
  })();
  await finish;
  beat("fall");
  const thrown = plan.attacker === "r" ? 1.6 : 0.5;
  const fall = Promise.all([
    go(stand(v), [{ transform: "rotate(0deg)", opacity: 1 }, { transform: `translateX(${cell(board) * thrown * toward}px) rotate(${80 * toward}deg)`, opacity: 0 }], 320, "cubic-bezier(.5,0,.9,.6)"),
    wv ? go(wv, [{ transform: "rotate(0deg)" }, { transform: `translate(${-30 * toward}px, -20px) rotate(-200deg)` }], 320) : Promise.resolve(),
  ]);
  // 7. The attacker steps onto the square.
  await Promise.all([fall, go(a, [{ transform: at(0.8) }, { transform: `translate(${dx}px, ${dy}px)` }], 160), wa ? go(wa, [{ transform: "rotate(0deg)" }], 160) : Promise.resolve(), rookMove]);
}
