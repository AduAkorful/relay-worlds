import { describe, expect, it } from "vitest";
import fixtures from "../../../realms/lib/orchard/fixtures.txt?raw";
import gnoTest from "../../../realms/lib/orchard/orchard_test.gno?raw";
import { parseHillside, type Season, type Tree, type Weather } from "../../src/chain/orchard";
import { preview, strike, total, yields, type Plot } from "../../src/orchard/rules";

const treeOf: (Tree | "")[] = ["", "apple", "cherry", "pine", "hive"];

describe("the fixtures from the Gno rules", () => {
  it("match the digest the Gno test pins", async () => {
    const digest = /const fixtureDigest = "([0-9a-f]{64})"/.exec(gnoTest)?.[1];
    expect(digest).toBeTruthy();
    const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(fixtures)));
    expect([...sum].map((b) => b.toString(16).padStart(2, "0")).join("")).toBe(digest);
  });

  it("are played the same way by the port, line by line", () => {
    let plots: Plot[] = [];
    let almanac: Season[] = [];
    let checked = 0;
    for (const line of fixtures.trim().split("\n")) {
      const f = line.split("|");
      const where = `${f[1]} ${f[0]} ${f[2]}`;
      if (f[0] === "hill") {
        const adj = f[3]!.split(";");
        plots = [...f[2]!].map((w, i) => ({ tree: "", paths: adj[i] ? adj[i].split(".").map(Number) : [], wet: w === "1", dried: false, frostbit: false }));
        almanac = f[4]!.split(";").map((entry) => {
          const [weather, place, hits] = entry.split(":");
          return { weather: weather as Weather, place: place!, hits: hits ? hits.split(".").map(Number) : [] };
        });
        continue;
      }
      if (f[0] === "plant") {
        plots = plots.map((plot, i) => (i === Number(f[3]) ? { ...plot, tree: f[4] as Tree } : plot));
        expect(yields(plots).join(","), where).toBe(f[5]);
        expect(total(plots), where).toBe(Number(f[6]));
      } else {
        const struck = strike(plots, almanac[Number(f[2]) - 1]!);
        plots = struck.plots;
        expect(struck.report, where).toBe(f[3]);
        expect(plots.map((p) => treeOf.indexOf(p.tree)).join(""), where).toBe(f[4]);
        expect(plots.map((p) => (p.dried ? 1 : 0)).join(""), where).toBe(f[5]);
        expect(plots.map((p) => (p.frostbit ? 1 : 0)).join(""), where).toBe(f[6]);
        expect(yields(plots).join(","), where).toBe(f[7]);
        expect(total(plots), where).toBe(Number(f[8]));
      }
      checked++;
    }
    // Eight plays of sixteen plantings and eight seasons.
    expect(checked).toBe(8 * 24);
  });
});

describe("the weather", () => {
  it("dries nothing new on a stretch already dry, as the realm's test says", () => {
    const row: Plot[] = [0, 1, 2, 3].map((i) => ({ tree: "", paths: [[1], [0, 2], [1, 3], [2]][i]!, wet: i < 2, dried: false, frostbit: false }));
    const drought: Season = { weather: "drought", place: "Stony Bend", hits: [0, 1] };
    const once = strike(row, drought);
    expect(once.report).toBe("Drought dried the stream at Stony Bend. 2 mounds are no longer by the stream.");
    expect(strike(once.plots, drought).report).toBe("Drought dried the stream at Stony Bend. 0 mounds are no longer by the stream.");
  });
});

describe("the planting preview", () => {
  // A row of four mounds, the first two by the stream: 0 - 1 - 2 - 3.
  function hillside(turn: number, trees: (Tree | "")[], season: Season) {
    const grown = yields(trees.map((tree, i) => ({ tree, paths: [[1], [0, 2], [1, 3], [2]][i]!, wet: i < 2, dried: false, frostbit: false })));
    const almanac = [{ weather: "fair", place: "", hits: [] }, season, ...Array.from({ length: 6 }, () => ({ weather: "fair", place: "", hits: [] }))];
    return parseHillside(JSON.stringify({
      cols: 4, rows: 3, turn, season: Math.floor(turn / 2) + 1, seat: ["a", "b", "b", "a"][turn % 4], stream: [1, 1, 2, 2],
      mounds: trees.map((tree, i) => ({ slot: i, nudge: 0, wet: i < 2, dried: false, frostbit: false, tree, grown: Math.max(0, grown[i]!), paths: [[1], [0, 2], [1, 3], [2]][i] })),
      hands: { a: ["apple"], b: ["pine"] }, bag: 10, almanac,
      reports: Array.from({ length: Math.floor(turn / 2) }, () => "Fair weather. The hillside rested."),
      harvest: grown.reduce((s, v) => s + Math.max(0, v), 0), harvestedAt: 0,
    }));
  }

  it("shows the tree's yield and what it does to its neighbours", () => {
    // Season 2's first planting: no weather yet. A hive beside the apple doubles it.
    const h = hillside(2, ["apple", "", "pine", ""], { weather: "frost", place: "Cold Hollow", hits: [1, 2] });
    const p = preview(h, "hive", 1);
    expect(p.before).toBe(3 + 4);
    expect(p.grows).toBe(0);
    expect(p.neighbours).toEqual([{ mound: 0, change: 3 }, { mound: 2, change: -3 }]);
    expect(p.planted).toBe(6 + 1);
    expect(p.weather).toBeNull();
  });

  it("adds the season's weather when the planting ends the season", () => {
    const h = hillside(3, ["", "cherry", "cherry", ""], { weather: "frost", place: "Cold Hollow", hits: [1, 2] });
    const p = preview(h, "apple", 0);
    expect(p.planted).toBe(3 + 2 + 1);
    expect(p.weather).toEqual({ report: "Frost settled on Cold Hollow. 2 cherries lost half their cherries.", harvest: 3 + 1 + 0, changed: [1, 2] });
    const sheltered = preview(h, "pine", 3);
    expect(sheltered.weather?.report).toBe("Frost settled on Cold Hollow. 1 cherry lost half its cherries. 1 cherry was sheltered by a pine.");
  });

  it("refuses a planted mound", () => {
    const h = hillside(2, ["apple", "", "pine", ""], { weather: "fair", place: "", hits: [] });
    expect(() => preview(h, "pine", 0)).toThrow("That mound is not free.");
  });
});
