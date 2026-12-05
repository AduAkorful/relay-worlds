import { describe, expect, it } from "vitest";
import {
  difficulty, fits, instructionText, keeps, lampsFrom, lampsHint, leversFrom, leversHint, leversNamed, makeLamps, makeLevers, noteText, orders, streamOf, struckBy,
} from "../../src/lantern/clue";
import { floorSeed, generateCode, generateOrder, openKey, PALETTE, sha256 } from "../../src/lantern/generate";
import { WORDS } from "../../src/lantern/generated/words";

const TIERS = {
  gentle: { letters: [4, 4, 5], switches: [4, 4, 4] },
  standard: { letters: [4, 4, 5, 5, 6], switches: [4, 4, 4, 5, 5] },
  hard: { letters: [5, 5, 6, 6, 7, 7, 8], switches: [5, 5, 5, 6, 6, 6, 6] },
} as const;

/** The real v1 floor for a run: the word, its colours and the order, as the realms make them. */
async function v1Floor(tier: keyof typeof TIERS, runId: number, floor: number) {
  const seed = await floorSeed("lantern-v1", runId, floor);
  const code = await generateCode(seed, await openKey(), TIERS[tier].letters[floor - 1]!);
  const order = await generateOrder(seed, code.word, TIERS[tier].switches[floor - 1]!);
  return { seed, code, order };
}

const digest = async (text: string) => sha256(new TextEncoder().encode(text));

describe("the lamps room", () => {
  it("has exactly one signal that fits, and it is the v1 word", { timeout: 60_000 }, async () => {
    for (const tier of Object.keys(TIERS) as (keyof typeof TIERS)[]) {
      for (let floor = 1; floor <= TIERS[tier].letters.length; floor++) {
        for (let run = 1; run <= 25; run++) {
          const { seed, code } = await v1Floor(tier, run, floor);
          const p = await makeLamps(seed, code.word, code.sequence, tier, floor);
          const d = difficulty(tier, floor);
          expect(p.signals).toContain(code.word);
          expect(p.signals.filter((w) => fits(w, p.lamps, p.notes))).toEqual([code.word]);
          // The lamps alone must not decide: at least one decoy fits them.
          expect(p.signals.filter((w) => fits(w, p.lamps, [])).length).toBeGreaterThanOrEqual(2);
          expect(p.notes.length).toBeGreaterThanOrEqual(2);
          expect(p.notes.filter((n) => n.kind === "is").length).toBeLessThanOrEqual(d.exact);
          expect(p.lamps.filter((c) => c === null).length).toBeGreaterThanOrEqual(d.dark);
          // A lit lamp keeps the v1 colour of its letter.
          p.lamps.forEach((c, i) => { if (c) expect(c).toBe(code.sequence[i]); });
          expect(new Set(p.signals).size).toBe(p.signals.length);
        }
      }
    }
  });

  it("can be drawn for every word of every length a tier asks for", { timeout: 60_000 }, async () => {
    const names = PALETTE.map((p) => p.name);
    for (const tier of Object.keys(TIERS) as (keyof typeof TIERS)[]) {
      TIERS[tier].letters.forEach((letters, index) => {
        for (const word of WORDS.filter((w) => w.length === letters)) {
          const shown: string[] = [];
          for (const c of word) if (!shown.includes(c)) shown.push(c);
          const sequence = [...word].map((c) => names[shown.indexOf(c)]!);
          const r = streamOf(new Uint8Array(16).map((_, i) => word.charCodeAt(i % word.length) + i));
          const p = lampsFrom(r, word, sequence, difficulty(tier, index + 1));
          expect(p.signals.filter((w) => fits(w, p.lamps, p.notes))).toEqual([word]);
        }
      });
    }
  });

  it("is the same every time for the same floor", async () => {
    const { seed, code } = await v1Floor("standard", 7, 3);
    const first = await makeLamps(seed, code.word, code.sequence, "standard", 3);
    expect(await makeLamps(seed, code.word, code.sequence, "standard", 3)).toEqual(first);
  });

  it("pins one floor, so a change to the generator is seen", async () => {
    const r = streamOf(await digest("relay-worlds/lantern-clue-fixture"));
    const p = lampsFrom(r, "LEAF", ["rose", "teal", "gold", "sage"], difficulty("standard", 1));
    expect({ lamps: p.lamps, signals: p.signals, notes: p.notes.map(noteText) }).toMatchSnapshot();
  });

  it("strikes a third of the wrong signals, then all but one", async () => {
    const { seed, code } = await v1Floor("hard", 3, 7);
    const p = await makeLamps(seed, code.word, code.sequence, "hard", 7);
    const wrong = p.signals.length - 1;
    expect(struckBy(p, 0)).toEqual([]);
    expect(struckBy(p, 1)).toHaveLength(Math.max(1, Math.round(wrong / 3)));
    expect(struckBy(p, 2)).toHaveLength(wrong - 1);
    expect(struckBy(p, 2)).not.toContain(code.word);
    expect(lampsHint(p, 3, code.word)).toContain(`It starts with ${code.word[0]}.`);
  });
});

describe("the levers room", () => {
  it("has exactly one order that keeps every instruction, and it is the v1 order", { timeout: 60_000 }, async () => {
    for (const tier of Object.keys(TIERS) as (keyof typeof TIERS)[]) {
      for (let floor = 1; floor <= TIERS[tier].switches.length; floor++) {
        for (let run = 1; run <= 25; run++) {
          const { seed, code, order } = await v1Floor(tier, run, floor);
          const p = await makeLevers(seed, code.word, order, tier, floor);
          const n = order.length;
          const fit = orders(n).filter((o) => p.instructions.every((i) => keeps(o, i, n)));
          expect(fit).toEqual([order]);
          expect(p.levers).toHaveLength(n);
          expect(new Set(p.levers.map((l) => l.colour)).size).toBe(n);
          expect(p.levers.filter((l) => l.etch).length).toBe(Math.min(difficulty(tier, floor).etch, 4));
          // Each instruction left matters.
          for (const ins of p.instructions) {
            const without = p.instructions.filter((i) => i !== ins);
            expect(orders(n).filter((o) => without.every((i) => keeps(o, i, n))).length).toBeGreaterThan(1);
          }
          if (tier === "hard") expect(p.instructions.some((i) => i.kind === "abs")).toBe(false);
        }
      }
    }
  });

  it("pins one floor, so a change to the generator is seen", async () => {
    const r = streamOf(await digest("relay-worlds/lantern-levers-fixture"));
    const p = leversFrom(r, [3, 1, 4, 2, 5], difficulty("standard", 4));
    expect({ levers: p.levers, instructions: p.instructions.map(instructionText) }).toMatchSnapshot();
  });

  it("names one lever, then half, then all but the last two", async () => {
    expect([1, 2, 3].map((l) => leversNamed(4, l))).toEqual([1, 2, 3]);
    expect([1, 2, 3].map((l) => leversNamed(6, l))).toEqual([1, 3, 4]);
    const p = leversFrom(streamOf(await digest("hint")), [2, 4, 1, 3], difficulty("gentle", 1));
    expect(leversHint(p, 1, [2, 4, 1, 3])).toBe(`Throw the ${p.levers[1]!.colour} lever first.`);
  });
});
