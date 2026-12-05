import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CodeEntry, Ledger, Levers, OrderLamps, SwitchEntry } from "../../src/lantern/FloorEntry";
import { instructionText, noteText, struckBy, withPuzzles } from "../../src/lantern/clue";
import { floorSeed, generateCode, generateOrder, openKey } from "../../src/lantern/generate";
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
    expect(holds("sequence", "a", "a")).toBe("The instructions");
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

describe("the puzzle halves", () => {
  async function floor() {
    const seed = await floorSeed("lantern-v1", 4, 2);
    const code = await generateCode(seed, await openKey(), 5);
    const order = await generateOrder(seed, code.word, 5);
    const clue = { word: code.word, sequence: code.sequence, legend: code.letters.map((letter, i) => ({ letter, color: code.colors[i] ?? "" })), order };
    return withPuzzles(clue, seed, "hard", 2);
  }

  it("shows the lamps to the code seat and the ledger to the other", async () => {
    const clue = await floor();
    const entry = (seat: "a" | "b", hintLevel = 0) => renderToStaticMarkup(
      <CodeEntry clue={clue} seat={seat} actor="a" split word="" blink={false} onChange={() => undefined} hintLevel={hintLevel} />,
    );
    const actor = entry("a");
    expect(actor).toContain("lantern");
    expect(actor).toContain("dark");
    expect(actor).not.toContain("Tonight&#x27;s signals");
    const ledger = entry("b");
    expect(ledger).not.toContain("lantern-svg");
    for (const signal of clue.lamps!.signals) expect(ledger).toContain(`>${signal}<`);
    expect(ledger).toContain(noteText(clue.lamps!.notes[0]!).replace("'", "&#x27;"));
    const struck = struckBy(clue.lamps!, 1)[0]!;
    expect(entry("b", 1)).toContain(`${struck}, struck out by a hint`);
  });

  it("shows the coloured levers to the switch seat and the instructions to the other", async () => {
    const clue = await floor();
    const entry = (seat: "a" | "b") => renderToStaticMarkup(
      <SwitchEntry clue={clue} count={5} seat={seat} codeActor="a" actor="b" split chosen={[]} blink={false} onToggle={() => undefined} />,
    );
    const levers = entry("b");
    expect(levers).toContain("lever-enamel");
    for (const lever of clue.levers!.levers) expect(levers).toContain(lever.colour);
    expect(levers).not.toContain("The keeper&#x27;s instructions");
    const orders = entry("a");
    expect(orders).not.toContain("lever-bank");
    expect(orders).toContain(instructionText(clue.levers!.instructions[0]!).replace(/'/g, "&#x27;").replace(/"/g, "&quot;"));
  });
});
