import { describe, expect, it } from "vitest";
import { byStream, parseHillside, PLANTINGS, seatFor, spotOf } from "../../src/chain/orchard";
import { parseProgress, presentRun, runTab } from "../../src/chain/progress";
import { orchardPaths } from "../../src/chain/rooms";
import { budgetLine, isOpenTier, orchardFacts, orchardSummary, parseTiers, tierLabel, tierSummary } from "../../src/chain/tiers";

const A = "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5";
const B = "g1us8428u2a5satrlxzagqqa5m6vmuze025anjlj";

// Gentle run 1 of the world salted "orchard-v1", drawn by the playtest's port of the
// generator (checked against the Gno fixtures) and written in the shape Hillside() writes.
const fresh = {"cols":5,"rows":4,"turn":0,"season":1,"seat":"a","stream":[2,1,1,2,1],"mounds":[{"slot":0,"nudge":9,"wet":false,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[1,5]},{"slot":1,"nudge":6,"wet":true,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[0,2]},{"slot":2,"nudge":24,"wet":true,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[1,3,6]},{"slot":3,"nudge":36,"wet":false,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[2,4,7]},{"slot":4,"nudge":63,"wet":true,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[3,8]},{"slot":5,"nudge":25,"wet":true,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[0,9]},{"slot":7,"nudge":30,"wet":true,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[2,7,11]},{"slot":8,"nudge":18,"wet":true,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[3,6,8,12]},{"slot":9,"nudge":4,"wet":true,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[4,7,13]},{"slot":10,"nudge":20,"wet":true,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[5,10,14]},{"slot":11,"nudge":52,"wet":false,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[9,11]},{"slot":12,"nudge":8,"wet":false,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[6,10,12,15]},{"slot":13,"nudge":32,"wet":true,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[7,11,13,16]},{"slot":14,"nudge":50,"wet":false,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[8,12,17]},{"slot":15,"nudge":37,"wet":false,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[9]},{"slot":17,"nudge":32,"wet":false,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[11,16]},{"slot":18,"nudge":21,"wet":false,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[12,15,17]},{"slot":19,"nudge":40,"wet":false,"dried":false,"frostbit":false,"tree":"","grown":0,"paths":[13,16]}],"hands":{"a":["pine","cherry","apple"],"b":["apple","apple","hive"]},"bag":16,"almanac":[{"weather":"fair","place":"","hits":[]},{"weather":"fair","place":"","hits":[]},{"weather":"fair","place":"","hits":[]},{"weather":"flood","place":"Mill Bend","hits":[2,4,6,7,8,12]},{"weather":"frost","place":"the High Meadow","hits":[0,1,5,9,10]},{"weather":"fair","place":"","hits":[]},{"weather":"fair","place":"","hits":[]},{"weather":"fair","place":"","hits":[]}],"reports":[],"harvest":0,"harvestedAt":0};

type Doc = Omit<typeof fresh, "reports"> & { reports: string[] };
const copy = (): Doc => JSON.parse(JSON.stringify(fresh)) as Doc;

// Season 1 played: A's apple by the stream on mound 1 grows 3, B's lone pine on mound 14 grows 4.
function seasonOne(): Doc {
  const doc = copy();
  doc.turn = 2;
  doc.season = 2;
  doc.seat = "b";
  doc.mounds[1]!.tree = "apple";
  doc.mounds[1]!.grown = 3;
  doc.mounds[14]!.tree = "pine";
  doc.mounds[14]!.grown = 4;
  doc.hands = { a: ["pine", "cherry", "cherry"], b: ["apple", "hive", "apple"] };
  doc.bag = 14;
  doc.reports = ["Fair weather. The hillside rested."];
  doc.harvest = 7;
  return doc;
}

function harvested(): Doc {
  const doc = seasonOne();
  doc.turn = PLANTINGS;
  doc.season = 8;
  doc.seat = "";
  doc.reports = Array.from({ length: 8 }, () => "Fair weather. The hillside rested.");
  doc.harvestedAt = 412;
  doc.bag = 0;
  doc.hands = { a: ["hive", "pine", "apple"], b: ["cherry", "apple", "pine"] };
  return doc;
}

const read = (doc: unknown) => parseHillside(JSON.stringify(doc));

describe("the hillside read", () => {
  it("reads a fresh hillside", () => {
    const h = read(fresh);
    expect(h.cols).toBe(5);
    expect(h.mounds).toHaveLength(18);
    expect(h.seat).toBe("a");
    expect(h.almanac.map((s) => s.weather)).toEqual(["fair", "fair", "fair", "flood", "frost", "fair", "fair", "fair"]);
    expect(h.almanac[3]).toEqual({ weather: "flood", place: "Mill Bend", hits: [2, 4, 6, 7, 8, 12] });
    expect(spotOf(h, h.mounds[6]!)).toEqual({ col: 2, row: 1 });
    expect(byStream(h.mounds[1]!)).toBe(true);
  });

  it("reads a hillside after a season and after the harvest", () => {
    const h = read(seasonOne());
    expect(h.season).toBe(2);
    expect(h.seat).toBe("b");
    expect(h.harvest).toBe(7);
    expect(h.reports).toEqual(["Fair weather. The hillside rested."]);
    const done = read(harvested());
    expect(done.seat).toBe("");
    expect(done.harvestedAt).toBe(412);
  });

  it("follows the realm's turn order", () => {
    // Season 1: A then B. Season 2: B then A. Each seat plants first four times.
    expect(Array.from({ length: PLANTINGS }, (_, t) => seatFor(t)).join("")).toBe("abbaabbaabbaabba");
  });

  it("knows a dried mound is no longer by the stream", () => {
    const doc = copy();
    doc.mounds[1]!.dried = true;
    expect(byStream(read(doc).mounds[1]!)).toBe(false);
  });

  const refusals: [string, (doc: Doc) => void][] = [
    ["a footpath one way only", (d) => { d.mounds[0]!.paths = [1]; }],
    ["a footpath to a missing mound", (d) => { d.mounds[0]!.paths = [1, 5, 40]; }],
    ["a footpath to itself", (d) => { d.mounds[0]!.paths = [0, 1, 5]; }],
    ["a mound with no footpath", (d) => { d.mounds[0]!.paths = []; }],
    ["a mound off the lattice", (d) => { d.mounds[17]!.slot = 20; }],
    ["mounds out of order", (d) => { d.mounds[1]!.slot = 0; }],
    ["a nudge over 63", (d) => { d.mounds[0]!.nudge = 64; }],
    ["a wet flag the stream disagrees with", (d) => { d.mounds[0]!.wet = true; }],
    ["a stream row on the edge", (d) => { d.stream[0] = 0; }],
    ["a stream of the wrong length", (d) => { d.stream.push(1); }],
    ["a dried mound that was never wet", (d) => { d.mounds[0]!.dried = true; }],
    ["frost on an empty mound", (d) => { d.mounds[1]!.frostbit = true; }],
    ["a tree it does not know", (d) => { (d.mounds[1] as { tree: string }).tree = "oak"; }],
    ["an empty mound that grows", (d) => { d.mounds[1]!.grown = 2; d.harvest = 2; }],
    ["more trees than plantings", (d) => { d.mounds[1]!.tree = "pine"; }],
    ["a seat out of turn", (d) => { d.seat = "b"; }],
    ["a season that disagrees with the plantings", (d) => { d.season = 2; }],
    ["too many plantings", (d) => { d.turn = 17; }],
    ["a harvest that is not the sum", (d) => { d.harvest = 1; }],
    ["a harvest block before the sixteenth tree", (d) => { d.harvestedAt = 5; }],
    ["a report for a season not played", (d) => { d.reports = ["Fair weather. The hillside rested."]; }],
    ["a pouch of four", (d) => { d.hands.a.push("apple"); }],
    ["a packet it does not know", (d) => { (d.hands.b as string[])[0] = "rose"; }],
    ["an almanac of seven seasons", (d) => { d.almanac.pop(); }],
    ["a first season that is not fair", (d) => { d.almanac[0] = { weather: "frost", place: "Rook Hill", hits: [0] }; }],
    ["fair weather with a zone", (d) => { d.almanac[1]!.hits = [0]; }],
    ["weather with no zone", (d) => { d.almanac[3]!.hits = []; }],
    ["a zone off the mounds", (d) => { d.almanac[3]!.hits = [2, 18]; }],
    ["weather it does not know", (d) => { (d.almanac[3] as { weather: string }).weather = "hail"; }],
  ];
  for (const [name, spoil] of refusals) {
    it(`refuses ${name}`, () => {
      const doc = copy();
      spoil(doc);
      expect(() => read(doc)).toThrow(/hillside/i);
    });
  }

  it("refuses frost on anything but a cherry, and a hive that grows", () => {
    const frosted = seasonOne();
    frosted.mounds[1]!.frostbit = true;
    expect(() => read(frosted)).toThrow(/frost/);
    const hive = seasonOne();
    hive.mounds[14]!.tree = "hive";
    expect(() => read(hive)).toThrow(/hive/);
  });

  it("refuses text that is not JSON", () => {
    expect(() => parseHillside("{")).toThrow("The hillside is not valid JSON.");
  });
});

describe("Orchard in the shared reads", () => {
  it("derives the hillside and the door from the Lobby", () => {
    expect(orchardPaths("gno.land/r/g1test/relay_worlds/orchard/lobby/v1")).toEqual({
      hillside: "gno.land/r/g1test/relay_worlds/orchard/hillside/v1",
      vault: "gno.land/r/g1test/relay_worlds/orchard/vault/v1",
    });
    expect(orchardPaths("gno.land/r/g1test/orchard")).toBeNull();
  });

  // The rows orchard.Tiers() writes, field for field.
  const tiers = JSON.stringify([
    { id: "gentle", floors: 1, attempts: 0, hintLevels: 0, budget: 0, splitDefault: false, splitLocked: false, missPenalty: 0, hintPenalties: [], grid: [5, 4], mounds: 18, seasons: 8, weather: { frost: 1, flood: 1, drought: 0 } },
    { id: "standard", floors: 1, attempts: 0, hintLevels: 0, budget: 240, splitDefault: false, splitLocked: false, missPenalty: 2, hintPenalties: [], grid: [6, 4], mounds: 20, seasons: 8, weather: { frost: 2, flood: 2, drought: 1 } },
    { id: "hard", floors: 1, attempts: 0, hintLevels: 0, budget: 160, splitDefault: false, splitLocked: false, missPenalty: 3, hintPenalties: [], grid: [6, 4], mounds: 20, seasons: 8, weather: { frost: 3, flood: 2, drought: 2 } },
  ]);

  it("reads an Orchard tier's terms", () => {
    const [gentle, standard, hard] = parseTiers(tiers);
    expect(standard!.orchard).toEqual({ cols: 6, rows: 4, mounds: 20, seasons: 8, frost: 2, flood: 2, drought: 1 });
    expect(tierLabel(gentle!)).toBe("Gentle · 18 mounds");
    expect(tierSummary(gentle!)).toBe("18 mounds over 8 seasons. 1 frost and 1 flood, in the almanac from the start. No block deadline.");
    expect(tierSummary(hard!)).toBe("20 mounds over 8 seasons. 3 frosts, 2 floods and 2 droughts, in the almanac from the start. 160 blocks to bring in the harvest.");
    expect(orchardSummary({ ...gentle!, budget: 0 }, { ...gentle!.orchard!, frost: 0, flood: 0 })).toBe("18 mounds over 8 seasons. Fair weather all year. No block deadline.");
  });

  it("refuses an Orchard tier that does not add up", () => {
    const rows = JSON.parse(tiers) as Record<string, unknown>[];
    expect(() => parseTiers(JSON.stringify([{ ...rows[0], mounds: 30 }]))).toThrow(/hillside/);
    expect(() => parseTiers(JSON.stringify([{ ...rows[0], weather: { frost: 5, flood: 2, drought: 1 } }]))).toThrow(/weather/);
    expect(() => parseTiers(JSON.stringify([{ ...rows[0], splitDefault: true }]))).toThrow(/orchard/);
  });

  it("leaves a Lantern tier without Orchard terms", () => {
    const [row] = parseTiers(JSON.stringify([{ id: "gentle", floors: 2, letters: [4, 4], switches: [3, 3], budget: 0, splitDefault: true, splitLocked: false }]));
    expect(row!.orchard).toBeNull();
  });

  function progress(detail: unknown) {
    return parseProgress(JSON.stringify({
      format: 3, world: "orchard", runID: 4, tier: "gentle", split: false, stage: "orchard", floor: 1,
      seats: { a: A, b: B }, triesLeft: null, hintLevel: 0, budget: { start: 0, length: 0 },
      bank: { seat: "", floor: 0 }, banked: 0, failed: "", rank: 0,
      keys: { pubA: "", pubB: "", anchor: "", rekeySeat: "", rekeyPub: "", rekeySealed: "" },
      guests: [],
      floors: [{ missCode: 0, missSequence: 0, hintCode: 0, hintSequence: 0, codeHeight: 0, sequenceHeight: 0, key: "", detail }],
    }));
  }

  it("puts the seat to plant on the tab", () => {
    const p = progress(seasonOne());
    expect(presentRun(p, "").current).toBe("custom");
    expect(presentRun(p, "").holder).toBe("b");
    expect(runTab(p, "b", false)).toBe("● Your turn to plant · Run 004");
    expect(runTab(p, "a", false)).toBe("");
  });
});

describe("an Orchard invitation's terms", () => {
  const [gentle, , hard] = parseTiers(JSON.stringify([
    { id: "gentle", floors: 1, budget: 0, splitDefault: false, splitLocked: false, grid: [5, 4], mounds: 18, seasons: 8, weather: { frost: 1, flood: 1, drought: 0 } },
    { id: "standard", floors: 1, budget: 240, splitDefault: false, splitLocked: false, grid: [6, 4], mounds: 20, seasons: 8, weather: { frost: 2, flood: 2, drought: 1 } },
    { id: "hard", floors: 1, budget: 160, splitDefault: false, splitLocked: false, grid: [6, 4], mounds: 20, seasons: 8, weather: { frost: 3, flood: 2, drought: 2 } },
  ]));

  it("is an open tier with no clue to split", () => {
    expect(isOpenTier(gentle!)).toBe(true);
    const [lantern] = parseTiers(JSON.stringify([{ id: "gentle", floors: 2, budget: 0, splitDefault: true, splitLocked: false }]));
    expect(isOpenTier(lantern!)).toBe(false);
  });

  it("lists the hillside, the budget and the planting order for each seat", () => {
    expect(orchardFacts(hard!, hard!.orchard!, "a")).toEqual([
      ["Hillside", "20 mounds, 8 seasons"],
      ["Budget", "160 blocks from acceptance"],
      ["You plant", "First in odd seasons"],
    ]);
    expect(orchardFacts(gentle!, gentle!.orchard!, "b")[1]).toEqual(["Budget", "No block deadline"]);
    expect(orchardFacts(gentle!, gentle!.orchard!, "b")[2]).toEqual(["You plant", "First in even seasons"]);
    expect(budgetLine(hard!)).toBe("160 blocks from acceptance");
  });
});
