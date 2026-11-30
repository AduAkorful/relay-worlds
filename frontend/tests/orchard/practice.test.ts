import gnoTest from "../../../realms/lib/orchard/orchard_test.gno?raw";
import { describe as group, expect, it } from "vitest";
import { describe, generate } from "../../src/orchard/generate";
import { newPractice, plant, PLANTINGS, seatFor } from "../../src/orchard/practice";

// The realm's TestGenerate pins these (realms/lib/orchard/orchard_test.gno).
const pinned: Record<string, string> = {
  gentle: "5x4|21111|0,1w,2w,3w,4w,5w,6w,7w,9w,10w,11,12,13,14,15,16,18,19|fair,flood:1:5:6:9,fair,fair,fair,fair,fair,frost:3:4:8:12:13|hphcccppcaaapacahhpahc",
  standard: "6x4|321121|0,1,2w,5w,6,7w,8w,9w,11w,12w,14,15,16w,17,18w,19,20,21,22,23|fair,flood:3:7:8:12,flood:2:6:7:12,fair,frost:6:7:10:11:12:16:17:18,fair,frost:3:8:12:13,drought:2:5:6:9:14|acachphaacpphpacpahchc",
  hard: "6x4|333323|1,2,3,5,6,7,8,9,10w,11,12w,13w,15w,16w,17w,18w,20w,21w,22,23w|fair,frost:4:5:10:11:15,flood:10:11:15:16,frost:1:2:6:7:8,frost:8:9:13:14:18:19,drought:8:12:13:16:17,drought:10:11:15,flood:8:13:14:19|pchccpphapaaapcchhhaca",
};

group("the practice hillside generator", () => {
  it("matches the realm's pinned hillsides, seed bag included", async () => {
    for (const id of ["gentle", "standard", "hard"]) {
      expect(describe(await generate(new TextEncoder().encode(`fixture-${id}`), id))).toBe(pinned[id]);
    }
  });

  it("the realm test still pins the same lines", () => {
    for (const line of Object.values(pinned)) expect(gnoTest).toContain(line);
  });
});

group("a practice hillside", () => {
  it("takes turns as the realm does and ends with the harvest", async () => {
    let state = await newPractice("gentle", new TextEncoder().encode("practice-test"));
    expect(state.hillside.hands.a).toHaveLength(3);
    expect(state.hillside.bag).toBe(16);
    expect(plant(state, 0, -1)).toBe("There is no such mound.");
    for (let turn = 0; turn < PLANTINGS; turn++) {
      expect(state.hillside.seat).toBe(seatFor(turn));
      const mound = state.hillside.mounds.findIndex((m) => m.tree === "");
      const next = plant(state, 0, mound);
      if (typeof next === "string") throw new Error(next);
      expect(plant(next, 0, mound)).toBe(turn === PLANTINGS - 1 ? "The harvest is in." : "That mound is already planted.");
      state = next;
    }
    expect(state.hillside.seat).toBe("");
    expect(state.hillside.reports).toHaveLength(8);
    expect(state.hillside.harvest).toBe(state.hillside.mounds.reduce((sum, m) => sum + Math.max(0, m.grown), 0));
  });

  it("orders the seats a b, b a, a b", () => {
    expect([0, 1, 2, 3, 4, 5].map(seatFor).join("")).toBe("abbaab");
  });
});
