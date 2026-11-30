import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PieceFigure, armyOf } from "../../src/duel/pieces";
import { duel } from "../../src/worlds/duel";
import { presentationFor } from "../../src/worlds/registry";
import type { BatonState } from "../../src/worlds/types";

describe("the Duel world module", () => {
  it("has the rooms the hub reads, in run order", () => {
    expect(duel.rooms.map((room) => room.type)).toEqual(["invitation", "custom", "finale", "guest"]);
    expect(duel.rooms.map((room) => room.actor)).toEqual(["b", "either", "either", "guest"]);
    expect(new Set(duel.rooms.map((room) => room.key)).size).toBe(duel.rooms.length);
  });

  it("is playable from the directory", () => {
    expect(presentationFor("duel")).toBe(duel);
    expect(duel.kind).toBe("duel");
  });

  it("draws its baton in every relay state", () => {
    const states: BatonState[] = ["idle", "yours", "partner", "pending", "rejected", "sealed"];
    for (const state of states) {
      expect(renderToStaticMarkup(<duel.Baton seed="7" state={state} />)).toContain(`is-${state}`);
    }
    expect(renderToStaticMarkup(<duel.Baton seed="7" label="Your move" />)).toContain('aria-label="Your move"');
  });

  it("draws the hero, the finale and the teaching", () => {
    expect(renderToStaticMarkup(<duel.HeroArt />)).toContain("hero-duel");
    expect(renderToStaticMarkup(<duel.Finale open seed="7" />)).toContain("duel-wall is-open");
    const Teach = duel.teach!;
    const teach = renderToStaticMarkup(<Teach />);
    expect(teach).toContain("six hours");
    expect(teach).toContain("a refused move still costs its fee");
  });

  it("gives each figure its own gradient", () => {
    const two = renderToStaticMarkup(<><PieceFigure kind="q" army="dawn" /><PieceFigure kind="q" army="dusk" label="Dusk queen" /></>);
    const ids = [...two.matchAll(/linearGradient id="([^"]+)"/g)].map((match) => match[1]);
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
    expect(two).toContain('aria-label="Dusk queen"');
    expect(armyOf("Q")).toBe("dawn");
    expect(armyOf("q")).toBe("dusk");
  });
});
