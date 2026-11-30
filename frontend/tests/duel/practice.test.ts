import { describe, expect, it } from "vitest";
import { move, newGame, resign } from "../../src/duel/practice";

function play(moves: string[]) {
  let board = newGame();
  for (const m of moves) {
    const next = move(board, m.slice(0, 2), m.slice(2, 4), m.slice(4));
    if (typeof next === "string") throw new Error(`${m}: ${next}`);
    board = next;
  }
  return board;
}

describe("a practice game", () => {
  it("ends Fool's mate with Player B winning", () => {
    const board = play(["f2f3", "e7e5", "g2g4", "d8h4"]);
    expect(board.result).toEqual({ winner: "b", how: "mate", at: 4 });
    expect(board.moves.map((m) => m.san).join(" ")).toBe("f3 e5 g4 Qh4#");
    expect(board.seat).toBe("");
  });

  it("refuses with the hall's sentences", () => {
    expect(move(newGame(), "e2", "e5", "")).toBe("That move is not legal.");
    expect(move(play(["f2f3", "e7e5", "g2g4", "d8h4"]), "e2", "e4", "")).toBe("The game is over.");
  });

  it("draws by repetition on the third time", () => {
    const board = play(["g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8"]);
    expect(board.result?.how).toBe("repetition");
  });

  it("lets the seat to move resign", () => {
    const board = resign(play(["e2e4"]));
    expect(typeof board !== "string" && board.result).toEqual({ winner: "a", how: "resign", at: 1 });
  });
});
