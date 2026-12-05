import { describe, expect, it, vi } from "vitest";
import { fightSound, playMove, type Beat, type FightMode, type FightPlan } from "../../src/duel/fight";
import type { PieceKind } from "../../src/duel/pieces";
import { SCORE_EFFECTS } from "../../src/sound/manifest";

// The choreography only needs a few things from the page. Every animation here finishes at once.
function element(): Record<string, unknown> {
  const el: Record<string, unknown> = {
    clientWidth: 400, dataset: {}, style: {},
    animate: () => ({ finished: Promise.resolve() }),
    appendChild() {}, remove() {},
  };
  el.querySelector = () => element();
  el.cloneNode = () => element();
  return el;
}
vi.stubGlobal("document", { createElement: () => element() });
vi.stubGlobal("setTimeout", (fn: () => void) => { fn(); return 0; });
const board = () => element() as unknown as HTMLElement;

const capture = (attacker: PieceKind, victim: PieceKind): FightPlan => ({ from: 52, to: 36, attacker, victim: { kind: victim, at: 36 } });

async function heard(plan: FightPlan, mode: FightMode = "battle") {
  const names: string[] = [];
  await playMove(board(), plan, mode, (name) => names.push(name));
  return names;
}

describe("the sounds of a capture", () => {
  it("names one sound for each beat, in the fight's order", async () => {
    expect(await heard(capture("b", "n"))).toEqual(["fight-charge", "fight-strike", "fight-answer-b", "fight-finish-b", "fight-fall"]);
  });

  it("adds a blow when the smaller piece nearly falls", async () => {
    expect(await heard(capture("p", "q"))).toEqual(["fight-charge", "fight-strike", "fight-answer-p", "fight-upset", "fight-finish-p", "fight-fall"]);
  });

  it("gallops for a knight, and strikes shield against a tower", async () => {
    expect((await heard(capture("n", "r"))).slice(0, 2)).toEqual(["fight-gallop", "fight-strike-stone"]);
  });

  it("is silent for a plain move", async () => {
    expect(await heard({ from: 52, to: 36, attacker: "p" })).toEqual([]);
  });

  it("keeps only the finishing blow with reduced motion", async () => {
    expect(await heard(capture("q", "r"), "reduced")).toEqual(["fight-finish-q"]);
  });

  it("leaves quick moves to the page's own move and capture sounds", async () => {
    expect(await heard(capture("r", "q"), "quick")).toEqual([]);
  });

  it("has a file for every sound a fight can name", () => {
    const beats: Beat[] = ["approach", "strike", "answer", "upset", "finish", "fall"];
    const kinds: PieceKind[] = ["p", "n", "b", "r", "q", "k"];
    for (const beat of beats) for (const a of kinds) for (const v of kinds) expect(SCORE_EFFECTS).toContain(fightSound(beat, capture(a, v)));
  });
});
