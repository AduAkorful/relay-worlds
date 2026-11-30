import { describe, expect, it } from "vitest";
import { qrPath } from "../../src/ui/QrCode";

describe("qrPath", () => {
  it("draws a square code with the three finder patterns", () => {
    const { size, d } = qrPath("https://example.test/w/lantern/run/7#seat=" + "ab".repeat(32));
    expect(size).toBeGreaterThanOrEqual(21);
    expect((size - 17) % 4).toBe(0);
    for (const [col, row] of [[0, 0], [size - 1, 0], [0, size - 1]]) {
      expect(d).toContain(`M${col} ${row}h1v1h-1z`);
    }
  });

  it("changes with the text", () => {
    expect(qrPath("a").d).not.toBe(qrPath("b").d);
  });
});
