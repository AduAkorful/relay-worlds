import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { parseHillside, type Hillside } from "../../src/chain/orchard";
import { layoutHillside } from "../../src/orchard/layout";
import { endingOf, placeMarks, SeasonEndOverlay, yieldChanges } from "../../src/orchard/SeasonEnd";

// A small hillside: four mounds in a row along the stream, a flood at the Ford in season 2
// and frost on the Meadow in seasons 3 and 4.
function hill(turn: number, trees: [string, number][], reports: string[], extra: Partial<Record<string, unknown>> = {}): Hillside {
  const mound = (slot: number, wet: boolean, paths: number[]) => ({ slot, nudge: 9, wet, dried: false, frostbit: false, tree: "", grown: 0, paths });
  const doc = {
    cols: 4, rows: 2, turn, season: Math.min(8, Math.floor(turn / 2) + 1), seat: turn >= 16 ? "" : ["a", "b", "b", "a"][turn % 4],
    stream: [1, 1, 1, 1],
    mounds: [mound(0, true, [1]), mound(1, true, [0, 2]), mound(2, true, [1, 3]), mound(3, true, [2])],
    hands: { a: ["apple", "pine", "cherry"], b: ["hive", "apple", "cherry"] }, bag: 10,
    almanac: [
      { weather: "fair", place: "", hits: [] },
      { weather: "flood", place: "the Ford", hits: [0, 1] },
      { weather: "frost", place: "the <Meadow>", hits: [2, 3] },
      { weather: "frost", place: "the <Meadow>", hits: [2, 3] },
      ...Array(4).fill({ weather: "fair", place: "", hits: [] }),
    ],
    reports, harvest: 0, harvestedAt: 0, ...extra,
  };
  trees.forEach(([tree, grown], i) => { if (tree) { doc.mounds[i]!.tree = tree; doc.mounds[i]!.grown = grown; doc.harvest += grown; } });
  return parseHillside(JSON.stringify(doc));
}

describe("what a read changed", () => {
  const before = hill(3, [["hive", 0], ["apple", 6], ["", 0], ["", 0]], ["Fair weather. The hillside rested."]);
  const after = hill(4, [["", 0], ["apple", 3], ["pine", 4], ["", 0]], ["Fair weather. The hillside rested.", "The stream flooded at the Ford. 1 hive was washed away."]);

  it("finds each tree's change and the tree the weather took", () => {
    expect(yieldChanges(before, after)).toEqual([
      { mound: 0, delta: 0, gone: true },
      { mound: 1, delta: -3, gone: false },
      { mound: 2, delta: 4, gone: false },
    ]);
  });

  it("names the season whose weather struck, and the harvest before and after", () => {
    const e = endingOf(before, after, 7)!;
    expect(e).toMatchObject({ id: 7, season: 1, weather: "flood", hits: [0, 1], from: 6, to: 7 });
    const mid = endingOf(after, hill(5, [["", 0], ["apple", 3], ["pine", 1], ["cherry", 1]], after.reports), 8)!;
    expect(mid.season).toBeNull();
    expect(mid.weather).toBeNull();
    expect(endingOf(after, after, 9)).toBeNull();
  });
});

describe("the places on the map", () => {
  const h = hill(0, [], []);
  const L = layoutHillside(h, 1, "gentle", false);

  it("labels each place once, with every season that strikes it", () => {
    const marks = placeMarks(h, L);
    expect(marks.map((m) => [m.place, m.seasons])).toEqual([["the Ford", [1]], ["the <Meadow>", [2, 3]]]);
    for (const m of marks) {
      expect(m.x).toBeGreaterThan(0);
      expect(m.y).toBeLessThan(L.view.h);
    }
  });

  it("names only the places still to come while the year runs", () => {
    const later = hill(4, [], ["Fair weather. The hillside rested.", "The stream flooded at the Ford. No hives were in its way."]);
    expect(placeMarks(later, L).map((m) => m.place)).toEqual(["the <Meadow>"]);
  });

  it("escapes a place name, lights the pointed season's place, and writes the basket's number", () => {
    const html = renderToStaticMarkup(<SeasonEndOverlay hillside={h} layout={L} ending={null} strong={2} reduced />);
    expect(html).toContain("the &lt;Meadow&gt; · 3, 4");
    expect(html).not.toContain("<Meadow>");
    expect(html).toMatch(/orchard-place is-lit"[^>]*>the &lt;Meadow&gt;/);
    expect(html).toContain('class="orchard-basket-n"');
  });

  it("plays the weather and the floating changes, but not under reduced motion", () => {
    const before = hill(3, [["hive", 0], ["apple", 6], ["", 0], ["", 0]], ["Fair weather. The hillside rested."]);
    const after = hill(4, [["", 0], ["apple", 3], ["pine", 4], ["", 0]], ["Fair weather. The hillside rested.", "The stream flooded at the Ford. 1 hive was washed away."]);
    const e = endingOf(before, after, 1)!;
    const moving = renderToStaticMarkup(<SeasonEndOverlay hillside={after} layout={L} ending={e} strong={null} reduced={false} />);
    expect(moving).toContain("orchard-end--flood");
    expect(moving).toContain("washed away");
    expect(moving).toContain("−3");
    expect(moving).toContain("+4");
    const still = renderToStaticMarkup(<SeasonEndOverlay hillside={after} layout={L} ending={e} strong={null} reduced />);
    expect(still).not.toContain("orchard-end");
    expect(still).not.toContain("orchard-float");
    expect(still).toContain(`>${after.harvest}</text>`);
  });
});
