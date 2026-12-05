import { describe, expect, it } from "vitest";
import { material } from "../../src/duel/material";
import { fromFen } from "../../src/duel/rules";

const board = (fen: string) => fromFen(fen)!.board;

describe("material", () => {
  it("is even at the start", () => {
    expect(material(board("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"))).toEqual({ taken: { dawn: [], dusk: [] }, lead: 0 });
  });

  it("lists what each side took and who is ahead", () => {
    // Dawn has taken a knight and a pawn; Dusk has taken a pawn.
    const m = material(board("r1bqkbnr/pppp1ppp/8/8/8/8/PPP1PPPP/RNBQKBNR w KQkq - 0 1"));
    expect(m.taken.dawn).toEqual(["p", "n"]);
    expect(m.taken.dusk).toEqual(["p"]);
    expect(m.lead).toBe(3);
  });

  it("does not count a promoted piece as missing", () => {
    const m = material(board("4k3/8/8/8/8/8/8/QQ2K3 w - - 0 1"));
    expect(m.taken.dusk).toEqual(["p", "p", "p", "p", "p", "p", "p", "p", "n", "n", "b", "b", "r", "r"]);
    expect(m.lead).toBe(18);
  });
});
