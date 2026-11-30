import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HowToPlayModal } from "../../src/ui/HowToPlay";
import { duel } from "../../src/worlds/duel";
import { lantern } from "../../src/worlds/lantern";
import { orchard } from "../../src/worlds/orchard";

describe("the world page's how-to-play modal", () => {
  it("shows each world its own rooms and rules", () => {
    for (const world of [lantern, duel, orchard]) {
      const html = renderToStaticMarkup(<HowToPlayModal world={world} onClose={() => {}} />);
      expect(html).toContain(`How ${world.name} is played`);
      for (const room of world.rooms) expect(html).toContain(room.who);
      expect(html.includes("<h3>Floors</h3>")).toBe(world === lantern);
    }
  });

  it("keeps the reader on the page", () => {
    const html = renderToStaticMarkup(<HowToPlayModal world={duel} onClose={() => {}} />);
    expect(html).toContain("six hours");
    expect(html).not.toContain("/how-to-play");
  });
});
