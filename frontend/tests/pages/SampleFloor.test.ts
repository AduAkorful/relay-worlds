import { describe, expect, it } from "vitest";
import { PALETTE } from "../../src/lantern/generate";
import { WORDS } from "../../src/lantern/generated/words";
import { sampleClue } from "../../src/pages/SampleFloor";

describe("sample floor", () => {
  it("is a real generated floor, the same every time", async () => {
    const first = await sampleClue();
    const again = await sampleClue();
    expect(again).toEqual(first);
    expect(WORDS).toContain(first.word);
    expect(first.word).toHaveLength(4);
    expect([...first.order].sort()).toEqual([1, 2, 3, 4]);
    const names = PALETTE.map((item) => item.name);
    expect(first.sequence.every((color) => names.includes(color))).toBe(true);
    // Each letter of the word has one legend colour, so Player B can read the panes back.
    for (const [index, letter] of first.word.split("").entries()) {
      expect(first.legend.find((item) => item.letter === letter)?.color).toBe(first.sequence[index]);
    }
  });
});
