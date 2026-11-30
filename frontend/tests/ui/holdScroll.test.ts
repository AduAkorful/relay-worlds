import { describe, expect, it } from "vitest";
import { heldHeight, releasedHeight } from "../../src/ui/holdScroll";

describe("holding the reader's place", () => {
  it("keeps the page as tall as the reader needs", () => {
    expect(heldHeight(411, 760, 0)).toBe(1171);
    expect(heldHeight(411.4, 760, 70)).toBe(1102);
  });

  it("only gives height back as the reader scrolls up", () => {
    expect(releasedHeight(1171, 300, 760, 0)).toBe(1060);
    expect(releasedHeight(1171, 900, 760, 0)).toBe(1171);
    expect(releasedHeight(1171, 0, 760, 0)).toBe(0);
  });
});
