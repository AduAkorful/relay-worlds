import { describe, expect, it } from "vitest";
import { runSounds, type RunHeard } from "../../../src/pages/run/RunMotion";

const at = (over: Partial<RunHeard> = {}): RunHeard => ({ stage: "code", floor: 1, misses: 0, slips: 0, banked: 0, actor: "a", bank: "", ...over });

describe("a Lantern run's sounds", () => {
  it("strikes the flint as the code is solved", () => {
    expect(runSounds(at(), at({ stage: "sequence", actor: "b" }), "lantern", "", false)).toEqual([["cue", "lit"], ["effect", "kindle"]]);
  });

  it("opens the floor's door as the switches hold, then hands over", () => {
    expect(runSounds(at({ stage: "sequence", actor: "b" }), at({ floor: 2, actor: "b" }), "lantern", "", false))
      .toEqual([["effect", "floor-door"], ["cue", "handoff"]]);
    expect(runSounds(at({ floor: 3, stage: "sequence" }), at({ floor: 3, stage: "finale", actor: "" }), "lantern", "", false))
      .toEqual([["effect", "floor-door"], ["cue", "win"]]);
  });

  it("gutters on a wrong code, and slips the levers on a wrong order", () => {
    expect(runSounds(at(), at({ misses: 1 }), "lantern", "", false)).toEqual([["cue", "miss"], ["effect", "gutter"]]);
    expect(runSounds(at({ stage: "sequence" }), at({ stage: "sequence", misses: 1, slips: 1 }), "lantern", "", false))
      .toEqual([["cue", "miss"], ["effect", "slip"], ["effect", "gutter"]]);
  });

  it("keeps the room's sounds to Lantern", () => {
    expect(runSounds(at({ stage: "duel", actor: "" }), at({ stage: "duel", actor: "", misses: 1 }), "duel", "", false)).toEqual([["cue", "refuse"]]);
  });

  it("rings the bell only when nothing else spoke, or the tab is hidden", () => {
    const before = at({ stage: "sequence", actor: "b" }), after = at({ floor: 2, actor: "b" });
    expect(runSounds(before, after, "lantern", "b", false).map(([, name]) => name)).not.toContain("turn");
    expect(runSounds(before, after, "lantern", "b", true).at(-1)).toEqual(["cue", "turn"]);
    expect(runSounds(at({ actor: "a" }), at({ actor: "b", stage: "sequence" }), "lantern", "b", false)).toEqual([["cue", "lit"], ["effect", "kindle"]]);
    expect(runSounds(at({ stage: "sequence", actor: "b", bank: "" }), at({ stage: "sequence", actor: "b", bank: "a" }), "lantern", "b", false)).toEqual([["cue", "turn"]]);
  });
});
