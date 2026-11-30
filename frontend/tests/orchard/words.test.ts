import { describe, expect, it } from "vitest";
import { parseBoard } from "../../src/chain/board";
import { harvestLine, orchardRowLine } from "../../src/orchard/words";

const A = "g1gy9gvym42yt0panye8my2vam4pczxf6wvx20en";
const B = "g1rdjqxzrf655h89nvk48y6lctqjpe944fdy465n";

describe("Orchard's records", () => {
  it("names whose turn it is, then the harvest", () => {
    expect(orchardRowLine({ seat: "a", harvest: 3 }, "orchard", "a")).toBe("Your turn to plant");
    expect(orchardRowLine({ seat: "a", harvest: 3 }, "orchard", "b")).toBe("Their turn");
    expect(orchardRowLine({ seat: "", harvest: 31 }, "finale", "b")).toBe("Harvest 31");
    // A run ended on the budget still has a seat to plant; the room decides.
    expect(orchardRowLine({ seat: "b", harvest: 7 }, "ended", "a")).toBe("Ended on the budget · harvest 7");
  });

  it("writes the result as the harvest, never a score", () => {
    expect(harvestLine({ outcome: "finished", points: 31, elapsed: 42, ranked: true, rank: 2 })).toBe("Harvest 31, in 42 blocks. Rank 2.");
    expect(harvestLine({ outcome: "finished", points: 0, elapsed: 1, ranked: false, rank: 0 })).toBe("Harvest 0, in 1 block.");
    expect(harvestLine({ outcome: "failed", points: 7, elapsed: 160, ranked: false, rank: 0 })).toBe("The block budget ran out before the harvest. 7 in the basket after 160 blocks.");
  });

  it("reads the harvest on a board row, and 0 where a world has no points", () => {
    const row = { rank: 1, lobby: "gno.land/r/g1test/relay_worlds/orchard/lobby/v1", runID: 4, tier: "hard", seats: { a: A, b: B }, banked: 1, score: 40, elapsed: 40 };
    expect(parseBoard(JSON.stringify([{ ...row, points: 31 }]))[0]!.points).toBe(31);
    expect(parseBoard(JSON.stringify([row]))[0]!.points).toBe(0);
    expect(() => parseBoard(JSON.stringify([{ ...row, points: -1 }]))).toThrow();
  });
});
