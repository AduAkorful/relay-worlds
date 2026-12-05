import { describe, expect, it } from "vitest";
import { nextBoundary, stemGain } from "../../src/sound/engine";
import { SCORE_EFFECTS, SCORE_STYLES } from "../../src/sound/manifest";
import { SCORE_MIX } from "../../src/sound/mix";
import { beepFor, firstTapStartsSound } from "../../src/sound/sound";
import { duelState, orchardState, runState, styleFor } from "../../src/sound/states";

const progress = (over: Partial<Parameters<typeof runState>[1]> = {}) => ({
  stage: "code" as const, floor: 1, triesLeft: 5 as number | null, bank: { seat: "", floor: 0 }, ...over,
});

describe("which music plays", () => {
  it("takes a world's style from its kind", () => {
    expect(styleFor(undefined)).toBe("lantern");
    expect(styleFor("duel")).toBe("duel");
    expect(styleFor("orchard")).toBe("orchard");
  });

  it("follows a Lantern run through its states", () => {
    expect(runState("lantern", progress({ stage: "invitation" }))).toBe("waiting");
    expect(runState("lantern", progress())).toBe("floor");
    expect(runState("lantern", progress({ floor: 3 }))).toBe("deep");
    expect(runState("lantern", progress({ triesLeft: 1 }))).toBe("lastTry");
    expect(runState("lantern", progress({ triesLeft: null }))).toBe("floor");
    expect(runState("lantern", progress({ bank: { seat: "a", floor: 2 } }))).toBe("bank");
    expect(runState("lantern", progress({ stage: "finale" }))).toBe("finale");
    expect(runState("lantern", progress({ stage: "complete" }))).toBe("finale");
    expect(runState("lantern", progress({ stage: "ended" }))).toBe("ended");
  });

  it("gives the Duel and Orchard a state before their own screens refine it", () => {
    expect(runState("duel", progress({ stage: "invitation" }))).toBe("waiting");
    expect(runState("duel", progress({ stage: "duel" }))).toBe("dawn");
    expect(runState("duel", progress({ stage: "guest" }))).toBe("end");
    expect(runState("orchard", progress({ stage: "orchard" }))).toBe("spring");
    expect(runState("orchard", progress({ stage: "complete" }))).toBe("harvest");
    expect(runState("orchard", progress({ stage: "ended" }))).toBe("ended");
  });

  it("plays the Duel's hall from the board", () => {
    expect(duelState({ result: null, check: false, seat: "a" }, { phase: "move", left: 50 })).toBe("dawn");
    expect(duelState({ result: null, check: false, seat: "b" }, { phase: "move", left: 50 })).toBe("dusk");
    expect(duelState({ result: null, check: true, seat: "b" }, { phase: "move", left: 50 })).toBe("check");
    expect(duelState({ result: null, check: true, seat: "b" }, { phase: "move", left: 9 })).toBe("clock");
    expect(duelState({ result: null, check: false, seat: "a" }, { phase: "grace", left: 20 })).toBe("clock");
    expect(duelState({ result: { winner: "a" }, check: false, seat: "" }, null)).toBe("end");
  });

  it("plays Orchard's year, with a warning before bad weather", () => {
    const fair = Array.from({ length: 8 }, () => ({ weather: "fair" }));
    expect(orchardState({ seat: "a", season: 1, almanac: fair })).toBe("spring");
    expect(orchardState({ seat: "b", season: 4, almanac: fair })).toBe("summer");
    expect(orchardState({ seat: "a", season: 8, almanac: fair })).toBe("autumn");
    const frost = fair.map((s, i) => (i === 3 ? { weather: "frost" } : s));
    expect(orchardState({ seat: "b", season: 4, almanac: frost })).toBe("summer-warn");
    expect(orchardState({ seat: "", season: 8, almanac: frost })).toBe("harvest");
  });
});

describe("the score's timing", () => {
  it("lands a change on the next bar line", () => {
    expect(nextBoundary(0, 0, 2)).toBe(2);
    expect(nextBoundary(1.99, 0, 2)).toBe(4); // too close to the coming bar: the one after
    expect(nextBoundary(2.5, 1, 2)).toBe(3);
    expect(nextBoundary(0, 5, 2)).toBe(5); // before the score starts: its first bar
  });

  it("silences a stem its state does not name", () => {
    expect(stemGain("lantern", "waiting", "drone")).toBeGreaterThan(0);
    expect(stemGain("lantern", "waiting", "theme")).toBe(0);
    expect(stemGain("lantern", "nowhere", "drone")).toBe(0);
  });
});

describe("the score's files", () => {
  // Vite lists the files; nothing is loaded.
  const files = new Set(Object.keys(import.meta.glob("../../public/audio/score/**/*.{ogg,m4a}")).map((path) => path.replace("../../public/audio/score/", "")));
  const both = (path: string) => files.has(`${path}.ogg`) && files.has(`${path}.m4a`);

  it("has every style the mix table plays, and every stem it names", () => {
    for (const [style, states] of Object.entries(SCORE_MIX)) {
      const spec = SCORE_STYLES[style];
      expect(spec, style).toBeDefined();
      for (const [state, mix] of Object.entries(states)) {
        for (const stem of Object.keys(mix.gains)) expect(spec!.stems, `${style}/${state}/${stem}`).toContain(stem);
      }
    }
  });

  it("has every stinger and effect the app cues", () => {
    const common = ["refuse", "turn", "accepted", "fail"];
    const cued: Record<string, string[]> = {
      lantern: [...common, "miss", "lit", "handoff", "bank", "win"],
      duel: [...common, "check", "promote", "win-a", "win-b", "draw"],
      orchard: [...common, "plant-apple", "plant-cherry", "plant-pine", "plant-hive", "season", "frost", "harvest"],
    };
    for (const [style, names] of Object.entries(cued)) for (const name of names) expect(SCORE_STYLES[style]!.stingers, `${style}/${name}`).toContain(name);
    for (const name of ["quill", "seal", "tile", "latch", "page", "lift", "place", "earth", "fair", "flood", "drought", "door", "chess-move", "chess-capture", "chess-castle"]) expect(SCORE_EFFECTS).toContain(name);
  });

  it("writes every file in both formats", () => {
    for (const [style, spec] of Object.entries(SCORE_STYLES)) {
      for (const name of [...spec.stems, ...spec.stingers, ...(spec.intro ? ["intro"] : [])]) expect(both(`${style}/${name}`), `${style}/${name}`).toBe(true);
      expect(spec.loop).toBeCloseTo((spec.bars * spec.perBar * 60) / spec.bpm, 2);
    }
    for (const name of SCORE_EFFECTS) expect(both(`fx/${name}`), `fx/${name}`).toBe(true);
  });

  it("keeps a beep behind every sound", () => {
    expect(beepFor("miss")).toBe("refuse");
    expect(beepFor("turn")).toBe("handoff");
    expect(beepFor("win-b")).toBe("finale");
    expect(beepFor("tile")).toBe("tick");
    expect(beepFor("plant-pine")).toBe("lock");
  });
});

describe("the first tap", () => {
  it("turns sound on for a visitor who hasn't chosen", () => {
    expect(firstTapStartsSound({ chosen: false }, false)).toBe(true);
    expect(firstTapStartsSound({ chosen: false }, false, "Enter")).toBe(true);
  });

  it("leaves a choice alone, a sound control, and keys that only move focus or close", () => {
    expect(firstTapStartsSound({ chosen: true }, false)).toBe(false);
    expect(firstTapStartsSound({ chosen: false }, true)).toBe(false);
    for (const key of ["Tab", "Escape", "Shift"]) expect(firstTapStartsSound({ chosen: false }, false, key)).toBe(false);
  });
});
