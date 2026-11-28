import { describe, expect, it } from "vitest";
import { ColourStrip } from "../ui/ColourStrip";
import { clueArtFor } from "./context";
import { lantern } from "./lantern";

describe("clueArtFor", () => {
  it("uses the code room's own art", () => {
    const art = lantern.rooms.find((room) => room.type === "code")?.Clue;
    expect(art).toBeDefined();
    expect(clueArtFor(lantern)).toBe(art);
  });

  it("falls back to plain swatches for a world without clue art", () => {
    const bare = { ...lantern, rooms: lantern.rooms.map(({ Clue: _clue, ...room }) => room) };
    expect(clueArtFor(bare)).toBe(ColourStrip);
  });
});
