import { describe, expect, it } from "vitest";
import { parseChainHead, parseProgress, pollWaitMs, presentRun, replayLead, runTab } from "../../src/chain/progress";
import { failureSentence, pairBestExpression, pairBestRun, parseResult, resultLine } from "../../src/chain/record";

const lobbyV1 = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/lobby/v1";

const fixture = `{"format":3,"world":"lantern","runID":12,"tier":"gentle","split":true,"stage":"code","floor":1,"seats":{"a":"g1a","b":"g1b"},"triesLeft":null,"hintLevel":0,"budget":{"start":0,"length":0},"bank":{"seat":"","floor":0},"banked":0,"failed":"","rank":0,"keys":{"pubA":"","pubB":"","anchor":"","rekeySeat":"","rekeyPub":"","rekeySealed":""},"guests":[],"floors":[{"missCode":0,"missSequence":0,"hintCode":0,"hintSequence":0,"codeHeight":0,"sequenceHeight":0,"key":""}]}`;

describe("parseProgress", () => {
  it("reads the format 3 fixture", () => {
    const progress = parseProgress(fixture);
    expect(progress.format).toBe(3);
    expect(progress.runId).toBe("12");
    expect(progress.triesLeft).toBeNull();
    expect(progress.floors).toHaveLength(1);
    expect(progress.keys.rekeySeat).toBe("");
    expect(presentRun(progress, "")).toMatchObject({ current: "code", holder: "a", sealed: true, floorLine: "Floor 1 of 1" });
  });

  it("reads a guest list and a solved floor", () => {
    const progress = parseProgress(JSON.stringify({
      format: 3,
      world: "lantern",
      runID: 4,
      tier: "standard",
      split: false,
      stage: "guest",
      floor: 2,
      seats: { a: "seat-a", b: "seat-b" },
      triesLeft: 1,
      hintLevel: 2,
      budget: { start: 10, length: 40 },
      bank: { seat: "", floor: 0 },
      banked: 2,
      failed: "",
      rank: 1,
      keys: { pubA: "", pubB: "", anchor: "", rekeySeat: "", rekeyPub: "", rekeySealed: "" },
      guests: [{ kind: "guest", world: "lantern", path: "gno.land/r/example/relay_worlds/lantern/bonus/v1", title: "The keeper's epilogue" }],
      floors: [
        { missCode: 1, missSequence: 0, hintCode: 0, hintSequence: 0, codeHeight: 20, sequenceHeight: 21, key: "revealed" },
        { missCode: 0, missSequence: 0, hintCode: 1, hintSequence: 0, codeHeight: 30, sequenceHeight: 31, key: "revealed" },
      ],
    }));
    expect(progress.guests[0]?.title).toBe("The keeper's epilogue");
    expect(progress.triesLeft).toBe(1);
    expect(presentRun(progress, "")).toMatchObject({ current: "guest", holder: null, sealed: false });
    expect(runTab(progress, "a")).toBe("Run 004 complete · Relay Worlds");
  });

  it("swaps the holder on an even floor", () => {
    const progress = parseProgress(JSON.stringify({
      format: 3, world: "lantern", runID: 8, tier: "standard", split: true,
      stage: "code", floor: 2, seats: { a: "seat-a", b: "seat-b" },
      triesLeft: 5, hintLevel: 0, budget: { start: 0, length: 0 },
      bank: { seat: "", floor: 0 }, banked: 0, failed: "", rank: 0,
      keys: { pubA: "", pubB: "", anchor: "", rekeySeat: "", rekeyPub: "", rekeySealed: "" },
      guests: [],
      floors: [
        { missCode: 0, missSequence: 0, hintCode: 0, hintSequence: 0, codeHeight: 4, sequenceHeight: 5, key: "" },
        { missCode: 0, missSequence: 0, hintCode: 0, hintSequence: 0, codeHeight: 0, sequenceHeight: 0, key: "" },
      ],
    }));
    expect(presentRun(progress, "")).toMatchObject({ current: "code", holder: "b" });
    expect(runTab(progress, "b")).toBe("● Your turn · Floor 2 · Run 008");
    expect(runTab(progress, "b", false)).toBe("● Your turn · Run 008");
    expect(runTab({ ...progress, bank: { seat: "a", floor: 1 } }, "b")).toBe("Bank? · Run 008");
    // The hub writes the proposing seat letter. The proposer waits for the partner.
    expect(runTab({ ...progress, bank: { seat: "b", floor: 1 } }, "b")).toBe("● Your turn · Floor 2 · Run 008");
  });

  it("refuses any format other than 3", () => {
    expect(() => parseProgress('{"format":2}')).toThrow("cannot read progress format 2");
    expect(() => parseProgress("{}")).toThrow("cannot read progress format none");
    expect(() => parseProgress("not json")).toThrow("not valid JSON");
  });
});

describe("replayLead", () => {
  it("keeps the hub's own first line", () => {
    expect(replayLead("Sealed until this floor is solved.\n\nOne miss.\n")).toBe("sealed");
    expect(replayLead("The floors are clear.\n\n")).toBe("clear");
    expect(replayLead("That floor is outside this tier.\n")).toBe("outside");
    expect(replayLead("Run does not exist.\n")).toBe("missing");
    expect(replayLead("A public clue.\n\nThis floor is not solved yet.\n\n")).toBe("open");
  });
});

describe("parseChainHead", () => {
  it("reads the head and ignores the other key fields", () => {
    expect(parseChainHead('{"pubA":"","pubB":"","anchor":"","head":"abc","rekeySeat":"","rekeyPub":"","rekeySealed":""}')).toBe("abc");
    expect(() => parseChainHead('{"pubA":""}')).toThrow("no chain head");
  });
});

describe("parseResult", () => {
  it("reads a finished result and its score line", () => {
    const result = parseResult(JSON.stringify({
      world: "lantern", lobby: lobbyV1, runID: 4, tier: "gentle", split: true,
      seats: { a: "seat-a", b: "seat-b" },
      banked: 2, reached: 2, outcome: "finished", failed: "",
      acceptedAt: 10, endedAt: 40, elapsed: 30, misses: 1, hints: 0, hintSum: 0, score: 40, ranked: true, rank: 1,
    }));
    expect(result.runId).toBe("4");
    expect(resultLine(result)).toBe("Finished. Score 40. 30 blocks. 1 miss. 0 hints. Rank 1.");
  });

  it("keeps a failed sentence", () => {
    const result = parseResult(JSON.stringify({
      world: "lantern", lobby: lobbyV1, runID: 5, tier: "hard", split: true,
      seats: { a: "seat-a", b: "seat-b" },
      banked: 0, reached: 1, outcome: "failed", failed: "The attempt limit was reached.",
      acceptedAt: 1, endedAt: 2, elapsed: 1, misses: 3, hints: 0, hintSum: 0, score: 31, ranked: false, rank: 0,
    }));
    expect(resultLine(result)).toBe("Ended on floor 1. The attempt limit was reached. 1 block. 3 misses. 0 hints.");
  });

  it("turns the stored ending codes into sentences", () => {
    const base = {
      world: "lantern", lobby: lobbyV1, runID: 6, tier: "standard", split: true,
      seats: { a: "seat-a", b: "seat-b" },
      banked: 1, reached: 2, outcome: "failed",
      acceptedAt: 1, endedAt: 8, elapsed: 7, misses: 5, hints: 1, hintSum: 1, score: 20, ranked: false, rank: 0,
    };
    expect(failureSentence("attempts")).toBe("The attempt limit was reached.");
    expect(failureSentence("budget")).toBe("The block budget has passed.");
    expect(failureSentence("keys")).toBe("The keys are lost.");
    expect(failureSentence("The light went out.")).toBe("The light went out.");
    expect(resultLine(parseResult(JSON.stringify({ ...base, failed: "attempts" })))).toBe("Ended on floor 2. The attempt limit was reached. 7 blocks. 5 misses. 1 hint.");
    expect(resultLine(parseResult(JSON.stringify({ ...base, failed: "budget" })))).toBe("Ended on floor 2. The block budget has passed. 7 blocks. 5 misses. 1 hint.");
    expect(resultLine(parseResult(JSON.stringify({ ...base, failed: "keys" })))).toBe("Ended on floor 2. The keys are lost. 7 blocks. 5 misses. 1 hint.");
  });
});

describe("pollWaitMs", () => {
  it("uses the block interval, then backs off, and waits while hidden", () => {
    expect(pollWaitMs(0, false, 6_000)).toBe(6_000);
    expect(pollWaitMs(0, false, 500)).toBe(2_000);
    expect(pollWaitMs(1, false, 6_000)).toBe(2_000);
    expect(pollWaitMs(4, false, 6_000)).toBe(15_000);
    expect(pollWaitMs(3, true, 6_000)).toBe(2_000);
  });

  it("finds the run that holds a pair's best", () => {
    const result = parseResult(JSON.stringify({
      world: "lantern", lobby: lobbyV1, runID: 9, tier: "gentle", split: false,
      seats: { a: "g12l4fvzd9fh36l54ymawn9t7504q32zh2jxje6n", b: "g1h6336w07xeveegstd7qnwwy4pjm0cum22utdzt" },
      banked: 3, reached: 3, outcome: "finished", failed: "",
      acceptedAt: 1, endedAt: 9, elapsed: 8, misses: 0, hints: 0, hintSum: 0, score: 8, ranked: false, rank: 0,
    }));
    expect(pairBestExpression("gno.land/r/x/record/v1", result)).toBe('gno.land/r/x/record/v1.PairBest(address("g12l4fvzd9fh36l54ymawn9t7504q32zh2jxje6n"), address("g1h6336w07xeveegstd7qnwwy4pjm0cum22utdzt"), "gentle", false)');
    expect(pairBestExpression("gno.land/r/x/record/v1", { ...result, seats: { a: "seat-a", b: "seat-b" } })).toBe("");
    expect(pairBestRun(JSON.stringify({ ...JSON.parse(JSON.stringify(result)), runID: 2, lobby: lobbyV1, ranked: true, rank: 1 }))).toEqual({ lobby: lobbyV1, runId: "2" });
    expect(pairBestRun("{}")).toBeNull();
    expect(() => parseResult(JSON.stringify({ world: "lantern", runID: 1 }))).toThrow("Lobby");
  });
});
