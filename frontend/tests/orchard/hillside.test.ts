import { describe, expect, it } from "vitest";
import { parseHillside, type Hillside } from "../../src/chain/orchard";
import type { Progress } from "../../src/chain/progress";
import { budgetLeft } from "../../src/orchard/OrchardHillside";
import { previewLines, TREE_RULE } from "../../src/orchard/explain";
import { layoutHillside, riverPoly } from "../../src/orchard/layout";
import { preview } from "../../src/orchard/rules";
import { moundLabel, sceneMarkup } from "../../src/orchard/scene";

// Gentle run 1 of the "orchard-v1" salt, as Hillside() writes it (see chain/orchard.test.ts).
const fresh = {"cols":5,"rows":4,"turn":0,"season":1,"seat":"a","stream":[2,1,1,2,1],"mounds":[{"slot":0,"nudge":9,"wet":false,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[1,5]},{"slot":1,"nudge":6,"wet":true,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[0,2]},{"slot":2,"nudge":24,"wet":true,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[1,3,6]},{"slot":3,"nudge":36,"wet":false,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[2,4,7]},{"slot":4,"nudge":63,"wet":true,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[3,8]},{"slot":5,"nudge":25,"wet":true,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[0,9]},{"slot":7,"nudge":30,"wet":true,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[2,7,11]},{"slot":8,"nudge":18,"wet":true,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[3,6,8,12]},{"slot":9,"nudge":4,"wet":true,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[4,7,13]},{"slot":10,"nudge":20,"wet":true,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[5,10,14]},{"slot":11,"nudge":52,"wet":false,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[9,11]},{"slot":12,"nudge":8,"wet":false,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[6,10,12,15]},{"slot":13,"nudge":32,"wet":true,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[7,11,13,16]},{"slot":14,"nudge":50,"wet":false,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[8,12,17]},{"slot":15,"nudge":37,"wet":false,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[9]},{"slot":17,"nudge":32,"wet":false,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[11,16]},{"slot":18,"nudge":21,"wet":false,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[12,15,17]},{"slot":19,"nudge":40,"wet":false,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[13,16]}],"hands":{"a":["pine","cherry","apple"],"b":["apple","apple","hive"]},"bag":16,"almanac":[{"weather":"fair","place":"","hits":[]},{"weather":"fair","place":"","hits":[]},{"weather":"fair","place":"","hits":[]},{"weather":"flood","place":"Mill Bend","hits":[2,4,6,7,8,12]},{"weather":"frost","place":"the High Meadow","hits":[0,1,5,9,10]},{"weather":"fair","place":"","hits":[]},{"weather":"fair","place":"","hits":[]},{"weather":"fair","place":"","hits":[]}],"reports":[],"harvest":0,"harvestedAt":0};

function withTrees(turn: number, trees: Record<number, [string, number]>, reports: string[] = []): Hillside {
  const doc = JSON.parse(JSON.stringify(fresh));
  doc.turn = turn;
  doc.season = Math.min(8, Math.floor(turn / 2) + 1);
  doc.seat = turn >= 16 ? "" : ["a", "b", "b", "a"][turn % 4];
  doc.reports = reports;
  let total = 0;
  for (const [i, [tree, grown]] of Object.entries(trees)) {
    doc.mounds[Number(i)].tree = tree;
    doc.mounds[Number(i)].grown = grown;
    total += grown;
  }
  doc.harvest = total;
  if (turn >= 16) doc.harvestedAt = 99;
  return parseHillside(JSON.stringify(doc));
}

const h = parseHillside(JSON.stringify(fresh));

describe("the hillside layout", () => {
  it("draws the same hillside for the same run, and another for another run", () => {
    expect(JSON.stringify(layoutHillside(h, 1, "gentle", false))).toBe(JSON.stringify(layoutHillside(h, 1, "gentle", false)));
    expect(layoutHillside(h, 2, "gentle", false).decor).not.toEqual(layoutHillside(h, 1, "gentle", false).decor);
  });

  it("puts every mound and hole inside the view, far rows smaller and higher", () => {
    for (const portrait of [false, true]) {
      const L = layoutHillside(h, 1, "gentle", portrait);
      expect(L.mounds).toHaveLength(18);
      expect(L.holes).toHaveLength(2);
      for (const m of [...L.mounds, ...L.holes]) {
        expect(m.x).toBeGreaterThan(0);
        expect(m.x).toBeLessThan(L.view.w);
        expect(m.y).toBeGreaterThan(L.view.sky);
        expect(m.y).toBeLessThan(L.view.h);
      }
      const far = L.mounds.filter((m) => (portrait ? m.col === 0 : m.row === 0));
      const near = L.mounds.filter((m) => (portrait ? m.col === h.cols - 1 : m.row === h.rows - 1));
      expect(Math.max(...far.map((m) => m.s))).toBeLessThan(Math.min(...near.map((m) => m.s)));
      expect(Math.max(...far.map((m) => m.y))).toBeLessThan(Math.min(...near.map((m) => m.y)));
    }
  });

  it("draws one footpath per pair of neighbours and stones where a path crosses the stream", () => {
    const L = layoutHillside(h, 1, "gentle", false);
    const pairs = h.mounds.reduce((n, m) => n + m.paths.length, 0) / 2;
    expect(L.paths).toHaveLength(pairs);
    for (const p of L.paths.filter((path) => path.cross)) {
      const a = L.mounds[p.i]!, b = L.mounds[p.j]!;
      expect(a.col).toBe(b.col);
      expect(Math.max(a.row, b.row)).toBe(h.stream[a.col]);
    }
    expect(riverPoly(L, 20)).toMatch(/^M[\d.-]+ [\d.-]+( L[\d.-]+ [\d.-]+)+Z$/);
  });
});

describe("the hillside scene", () => {
  const L = layoutHillside(h, 1, "gentle", false);
  const base = { layout: L, picked: null, trial: null, pending: null, fresh: [], focusSeason: null, reduced: true };

  it("keeps the bees still under reduced motion", () => {
    const bees = withTrees(2, { 1: ["hive", 0], 2: ["apple", 6] }, ["Fair weather. The hillside rested."]);
    const at = { ...base, hillside: bees, layout: layoutHillside(bees, 1, "gentle", false), plantable: false };
    expect(sceneMarkup({ ...at, reduced: false })).toContain("<animateMotion");
    expect(sceneMarkup(at)).not.toContain("<animateMotion");
  });

  it("lets the planting seat choose only empty mounds", () => {
    const planted = withTrees(2, { 1: ["apple", 3], 14: ["pine", 4] }, ["Fair weather. The hillside rested."]);
    const markup = sceneMarkup({ ...base, hillside: planted, layout: layoutHillside(planted, 1, "gentle", false), plantable: true });
    expect(markup.match(/data-mound="/g)).toHaveLength(18);
    expect(markup.match(/tabindex="0" role="button"/g)).toHaveLength(16);
    expect(markup).toMatch(/aria-label="Mound 2, row \d+, column \d+, by the stream: apple, 3 apples\. /);
    expect(sceneMarkup({ ...base, hillside: planted, layout: layoutHillside(planted, 1, "gentle", false), plantable: false })).not.toContain('role="button"');
  });

  it("draws a trial tree as a ghost and a sent one as pending", () => {
    const trial = sceneMarkup({ ...base, hillside: h, plantable: true, picked: 2, trial: { mound: 2, tree: "apple", grown: Array(18).fill(0).map((_, i) => (i === 2 ? 3 : 0)) } });
    expect(trial).toContain('class="orchard-ghost"');
    expect(trial).toContain("orchard-spot can picked");
    const sent = sceneMarkup({ ...base, hillside: h, plantable: true, pending: { mound: 2, tree: "apple" } });
    expect(sent).toContain("orchard-ghost is-pending");
    expect(sent).not.toContain('role="button"');
  });

  it("names this season's and next season's weather, and the harvest", () => {
    const later = withTrees(6, {}, ["a.", "b.", "c."].map((x) => `Fair weather. The hillside rested${x.slice(1)}`));
    const markup = sceneMarkup({ ...base, hillside: later, layout: layoutHillside(later, 1, "gentle", false), plantable: false });
    expect(markup).toContain("Flood · end of this season");
    expect(markup).toContain("Frost · next season");
    expect(markup).toContain("season 4 of 8");
  });

  it("writes no chain text into the markup", () => {
    const markup = sceneMarkup({ ...base, hillside: h, plantable: true, focusSeason: 3 });
    for (const season of h.almanac) if (season.place) expect(markup).not.toContain(season.place);
  });

  it("says when the harvest is in", () => {
    const done = withTrees(16, { 1: ["apple", 3] }, Array(8).fill("Fair weather. The hillside rested."));
    expect(sceneMarkup({ ...base, hillside: done, layout: layoutHillside(done, 1, "gentle", false), plantable: false })).toContain("The harvest is in");
    expect(moundLabel(done, 0)).toMatch(/^Mound 1, row 1, column 1(, by [a-z ]+)?: empty\. (Footpaths to mounds? [\d, and]+|No footpaths)\.$/);
  });

  it("names each mound's place, what grows there and the mounds its paths reach", () => {
    const planted = withTrees(2, { 1: ["apple", 3] }, ["Fair weather. The hillside rested."]);
    const m = planted.mounds[1]!;
    const label = moundLabel(planted, 1);
    expect(label).toContain(`Mound 2, row ${Math.floor(m.slot / planted.cols) + 1}, column ${(m.slot % planted.cols) + 1}`);
    expect(label).toContain("apple, 3 apples");
    for (const j of m.paths) expect(label).toMatch(new RegExp(`\\b${j + 1}\\b`));
  });
});

describe("the planting panel", () => {
  it("puts the preview in sentences, with the weather when the planting ends the season", () => {
    const one = withTrees(1, { 1: ["cherry", 0] });
    const lines = previewLines(one, "apple", 2, preview(one, "apple", 2));
    expect(lines[0]).toBe("An apple here grows 3 apples: it's by the stream.");
    expect(lines).toContain("The cherry next to it grows from 0 to 1 cherry: one more planted neighbour.");
    expect(lines).toContain("Harvest 0 → 4.");
    expect(lines[lines.length - 1]).toBe("Then this season's weather: Fair weather. The hillside rested. Harvest 4.");
  });

  it("says why a tree grows what it grows", () => {
    expect(previewLines(h, "apple", 0, preview(h, "apple", 0))[0]).toBe("An apple here grows 1 apple: it's away from the stream (3 by the stream).");
    expect(previewLines(h, "cherry", 0, preview(h, "cherry", 0))[0]).toBe("A cherry here grows nothing yet: 1 for each planted neighbour, and none is planted.");
    expect(previewLines(h, "pine", 0, preview(h, "pine", 0))[0]).toBe("A pine here grows 4 cones: nothing is planted beside it.");
    expect(previewLines(h, "hive", 0, preview(h, "hive", 0))[0]).toBe("A hive grows nothing itself, and no apple or cherry is beside it yet.");
  });

  it("names the knock-on changes and why", () => {
    const fair = ["Fair weather. The hillside rested."];
    const pine = withTrees(2, { 0: ["pine", 4] }, fair);
    expect(previewLines(pine, "cherry", 1, preview(pine, "cherry", 1))).toEqual([
      "A cherry here grows 1 cherry: 1 for each planted neighbour, and it has 1.",
      "The pine next to it drops from 4 to 1 cone: it's no longer alone.",
      "Harvest 4 → 2.",
    ]);
    const hive = withTrees(2, { 1: ["apple", 3], 3: ["cherry", 0] }, fair);
    const lines = previewLines(hive, "hive", 2, preview(hive, "hive", 2));
    expect(lines[0]).toBe("A hive grows nothing itself. It doubles the 2 trees beside it that bear fruit.");
    expect(lines).toContain("The apple next to it grows from 3 to 6 apples: the hive doubles it.");
    expect(lines).toContain("The cherry next to it grows from 0 to 2 cherries: one more planted neighbour, and the hive doubles it.");
    const pines = withTrees(2, { 1: ["pine", 4], 3: ["pine", 4] }, fair);
    expect(previewLines(pines, "apple", 2, preview(pines, "apple", 2))).toContain("2 pines next to it each drop from 4 to 1 cone: they're no longer alone.");
  });

  it("gives every seed packet its rule", () => {
    expect(TREE_RULE.pine).toBe("4 alone, 1 with anything planted beside it.");
    expect(Object.keys(TREE_RULE).sort()).toEqual(["apple", "cherry", "hive", "pine"]);
  });

  it("counts the budget's blocks from the run's start and the newest block", () => {
    const progress = { budget: { start: 100, length: 160 } } as Progress;
    expect(budgetLeft(progress, "150")).toBe(110);
    expect(budgetLeft(progress, "300")).toBe(-40);
    expect(budgetLeft({ budget: { start: 100, length: 0 } } as Progress, "150")).toBeNull();
    expect(budgetLeft(progress, "")).toBeNull();
  });
});
