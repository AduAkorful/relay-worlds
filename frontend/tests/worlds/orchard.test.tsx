import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { leafFor, LEAF, treeMarkup, TreeFigure } from "../../src/orchard/trees";
import { orchard } from "../../src/worlds/orchard";
import { presentationFor } from "../../src/worlds/registry";
import type { BatonState } from "../../src/worlds/types";

describe("the Orchard world module", () => {
  it("has the rooms the hub reads, in run order", () => {
    expect(orchard.rooms.map((room) => room.type)).toEqual(["invitation", "custom", "finale", "guest"]);
    expect(orchard.rooms.map((room) => room.actor)).toEqual(["b", "either", "either", "guest"]);
    expect(new Set(orchard.rooms.map((room) => room.key)).size).toBe(orchard.rooms.length);
  });

  it("is playable from the directory", () => {
    expect(presentationFor("orchard")).toBe(orchard);
    expect(orchard.kind).toBe("orchard");
  });

  it("draws its baton in every relay state", () => {
    const states: BatonState[] = ["idle", "yours", "partner", "pending", "rejected", "sealed"];
    for (const state of states) {
      expect(renderToStaticMarkup(<orchard.Baton seed="7" state={state} />)).toContain(`is-${state}`);
    }
    expect(renderToStaticMarkup(<orchard.Baton seed="7" label="Your turn" />)).toContain('aria-label="Your turn"');
  });

  it("draws the hero, the card, the finale and the teaching", () => {
    expect(renderToStaticMarkup(<orchard.HeroArt />)).toContain("hero-orchard");
    const Card = orchard.CardArt!;
    expect(renderToStaticMarkup(<Card />)).toContain("orchard-card");
    expect(renderToStaticMarkup(<orchard.Finale open seed="7" />)).toContain("orchard-press is-open");
    const Teach = orchard.teach!;
    const teach = renderToStaticMarkup(<Teach />);
    for (const word of ["Apple", "Cherry", "Pine", "Hive", "Frost", "Flood", "Drought", "Fair"]) expect(teach).toContain(word);
  });
});

describe("the field-guide trees", () => {
  const count = (markup: string, cls: string) => markup.split(`class="${cls}"`).length - 1;

  it("hang one fruit per unit grown, up to the canopy's spots", () => {
    expect(count(treeMarkup("apple", { grown: 3 }), "orchard-fruit")).toBe(3);
    expect(count(treeMarkup("apple", { grown: 40 }), "orchard-fruit")).toBe(12);
    expect(count(treeMarkup("pine", { grown: 4 }), "orchard-fruit")).toBe(4);
    expect(count(treeMarkup("cherry", { grown: 2, lost: 2 }), "orchard-fruit is-lost")).toBe(2);
    expect(treeMarkup("hive", { grown: 5 })).not.toContain("orchard-fruit");
  });

  it("frost the cherry's blossom", () => {
    expect(treeMarkup("cherry", { frosted: true })).toContain("#d3dde9");
    expect(treeMarkup("cherry")).not.toContain("#d3dde9");
  });

  it("turn the leaves with the seasons", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(leafFor)).toEqual([LEAF[0], LEAF[1], LEAF[2], LEAF[3], LEAF[0], LEAF[1], LEAF[2], LEAF[3]]);
  });

  it("label a figure when asked", () => {
    expect(renderToStaticMarkup(<TreeFigure kind="pine" label="Pine" />)).toContain('aria-label="Pine"');
    expect(renderToStaticMarkup(<TreeFigure kind="pine" />)).toContain('aria-hidden="true"');
  });
});
