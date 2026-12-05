import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Ledger, Levers, OrderLamps } from "../../src/lantern/FloorEntry";
import { LanternTable, holds, type Rung } from "../../src/lantern/LanternTable";

const ladder: Rung[] = [{ n: 1, state: "cleared" }, { n: 2, state: "current" }, { n: 3, state: "ahead" }];

function table(props: Partial<Parameters<typeof LanternTable>[0]> = {}) {
  return renderToStaticMarkup(
    <LanternTable viewer="b" names={{ a: "Amber Heron", b: "Winter Dune" }} room="code" actor="b" codeActor="b" floor={2} floors={3}
      ladder={ladder} triesLeft={2} triesMax={3} hintsUsed={1} hintsMax={3} status={{ title: "Your move" }} stage={<p>stage</p>} stageKey="2-code"
      chronicle={[]} {...props} />,
  );
}

describe("Lantern's table", () => {
  it("gives each seat its half of the room", () => {
    expect(holds("code", "a", "a")).toBe("The lamps");
    expect(holds("code", "b", "a")).toBe("The ledger");
    expect(holds("sequence", "a", "a")).toBe("The order");
    expect(holds("sequence", "b", "a")).toBe("The levers");
    expect(holds("finale", "a", "a")).toBe("");
  });

  it("puts the viewer's bar under the stage and marks whose move it is", () => {
    const html = table();
    expect(html.indexOf("Amber Heron")).toBeLessThan(html.indexOf("stage"));
    expect(html.indexOf("Winter Dune")).toBeGreaterThan(html.indexOf("stage"));
    expect(html).toContain("Your move");
    expect(html).toContain("The descent · floor 2 of 3");
    expect(html).toContain("Floor 1 · cleared");
  });

  it("counts tries as flames, and says when there is no limit", () => {
    expect(table()).toContain("2 tries left");
    expect(table({ triesLeft: null, triesMax: 0 })).toContain("No limit on tries here.");
    expect(table()).toContain("1 of 3 hints taken in this room.");
  });

  it("leaves the tries and the turn out between rooms", () => {
    const html = table({ room: "finale", actor: null });
    expect(html).not.toContain("tries left");
    expect(html).not.toContain("Your move</span>");
  });
});

describe("Lantern's room pieces", () => {
  it("reads the ledger, the order and the levers out loud", () => {
    const ledger = renderToStaticMarkup(<Ledger legend={[{ letter: "G", color: "gold" }, { letter: "L", color: "rose" }]} />);
    expect(ledger).toContain("gold");
    expect(ledger).toContain('aria-label="is G"');
    expect(renderToStaticMarkup(<OrderLamps order={[2, 4, 1, 3]} split={false} />)).toContain('aria-label="The order: 2, 4, 1, 3"');
    const levers = renderToStaticMarkup(<Levers count={4} chosen={[3, 1]} blink={false} locked={false} onToggle={() => {}} />);
    expect(levers).toContain('aria-label="Lever 3, thrown 1st"');
    expect(levers).toContain('aria-label="Lever 1, thrown 2nd"');
    expect(levers).toContain('aria-label="Lever 2"');
  });
});
