import { describe, expect, it } from "vitest";
import type { DuelBoard, DuelHow } from "../../src/chain/duel";
import { cellOf, squareAt } from "../../src/duel/Board";
import { fromFen, squareOf } from "../../src/duel/rules";
import { allLines, makeVoice, underdog } from "../../src/duel/voices";
import { endingLine, moveLine, stateLine } from "../../src/duel/words";
import { CLAIM_MARGIN, START_FEN, clockState, planFor, replayPositions } from "../../src/duel/DuelHall";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

function boardWith(over: Partial<DuelBoard> = {}): DuelBoard {
  return {
    fen: START, turn: "w", seat: "a", check: false, moves: [], drawOffer: "", result: null,
    clock: { move: 60, grace: 10, since: 1000, deadline: 1060, closes: 1070, now: 1000 },
    ...over,
  };
}

const at = (name: string, flipped = false) => cellOf(squareOf(name)!, flipped);

describe("board cells", () => {
  it("round-trips every square in both orientations", () => {
    for (const flipped of [false, true]) {
      for (let square = 0; square < 64; square++) expect(squareAt(cellOf(square, flipped), flipped)).toBe(square);
    }
    expect(at("a8")).toBe(0);
    expect(at("h1")).toBe(63);
    expect(at("h1", true)).toBe(0);
  });
});

describe("planFor", () => {
  it("walks a plain move", () => {
    const plan = planFor(fromFen(START)!, "e2e4", false);
    expect(plan).toEqual({ from: at("e2"), to: at("e4"), attacker: "p" });
  });

  it("names the piece taken and where it stood", () => {
    const pos = fromFen("rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2")!;
    expect(planFor(pos, "e4d5", true)).toEqual({ from: at("e4", true), to: at("d5", true), attacker: "p", victim: { kind: "p", at: at("d5", true) } });
  });

  it("takes en passant beside the target square", () => {
    const pos = fromFen("rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3")!;
    const plan = planFor(pos, "e5f6", false)!;
    expect(plan.victim).toEqual({ kind: "p", at: at("f5") });
    expect(plan.to).toBe(at("f6"));
  });

  it("walks the rook with a castling king, on both wings", () => {
    const pos = fromFen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1")!;
    expect(planFor(pos, "e1g1", false)!.rook).toEqual({ from: at("h1"), to: at("f1") });
    expect(planFor(pos, "e1c1", false)!.rook).toEqual({ from: at("a1"), to: at("d1") });
    const black = fromFen("r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1")!;
    expect(planFor(black, "e8c8", true)!.rook).toEqual({ from: at("a8", true), to: at("d8", true) });
  });

  it("returns nothing for an empty square or a bad move text", () => {
    expect(planFor(fromFen(START)!, "e4e5", false)).toBeNull();
    expect(planFor(fromFen(START)!, "z9e4", false)).toBeNull();
  });
});

describe("clockState", () => {
  it("counts the move time, then the grace, then stops", () => {
    expect(clockState(boardWith(), 0)).toEqual({ phase: "move", left: 60, claimable: false });
    expect(clockState(boardWith(), 59.5)).toEqual({ phase: "move", left: 0.5, claimable: false });
    expect(clockState(boardWith(), 60)).toEqual({ phase: "move", left: 0, claimable: false });
    expect(clockState(boardWith(), 64)).toEqual({ phase: "grace", left: 6, claimable: false });
    expect(clockState(boardWith(), 70)).toEqual({ phase: "grace", left: 0, claimable: false });
    expect(clockState(boardWith(), 71)).toEqual({ phase: "out", left: 0, claimable: false });
  });

  it("offers a claim only a block after the grace closes", () => {
    expect(clockState(boardWith(), 70 + CLAIM_MARGIN).claimable).toBe(false);
    expect(clockState(boardWith(), 70.5 + CLAIM_MARGIN).claimable).toBe(true);
  });

  it("starts from the board's block time, not the browser's", () => {
    const late = boardWith({ clock: { move: 60, grace: 10, since: 1000, deadline: 1060, closes: 1070, now: 1065 } });
    expect(clockState(late, 0)).toEqual({ phase: "grace", left: 5, claimable: false });
  });
});

describe("endingLine", () => {
  const ended = (how: DuelHow, winner: "a" | "b" | "") => boardWith({ seat: "", result: { winner, how, at: 1 } });

  it("names the winner of a decisive game", () => {
    expect(endingLine(ended("mate", "a"))).toBe("Checkmate. Dawn wins.");
    expect(endingLine(ended("time", "b"))).toBe("Dusk wins on time.");
    expect(endingLine(ended("resign", "a"))).toBe("Dusk yields. Dawn wins.");
    expect(endingLine(ended("resign", "b"))).toBe("Dawn yields. Dusk wins.");
  });

  it("says why a draw is a draw", () => {
    for (const how of ["agreed", "stalemate", "material", "repetition", "fifty"] as const) {
      expect(endingLine(ended(how, ""))).toMatch(/^A draw/);
    }
  });

  it("is empty while the game is on", () => {
    expect(endingLine(boardWith())).toBe("");
  });

  it("says whose move it is for a list of games", () => {
    expect(stateLine(boardWith(), "a")).toBe("Your move");
    expect(stateLine(boardWith(), "b")).toBe("Their move");
    expect(stateLine(boardWith(), "")).toBe("Dawn to move");
    expect(stateLine(ended("agreed", ""), "a")).toBe("A draw, by agreement.");
    const late = boardWith({ clock: { move: 60, grace: 10, since: 1000, deadline: 1060, closes: 1070, now: 1071 } });
    expect(stateLine(late, "a")).toBe("Your time ran out");
    expect(stateLine(late, "b")).toBe("Their time ran out. Claim the game");
  });
});

describe("moveLine", () => {
  it("writes each move as a plain record", () => {
    expect(moveLine("a", "n", "g1f3", null, false)).toBe("Dawn's knight to f3.");
    expect(moveLine("b", "b", "c5f2", "p", true)).toBe("Dusk's bishop takes the pawn on f2. Check.");
    expect(moveLine("a", "k", "e1g1", null, false)).toBe("Dawn castles on the king's side.");
    expect(moveLine("b", "k", "e8c8", null, false)).toBe("Dusk castles on the queen's side.");
    expect(moveLine("a", "p", "e7e8q", null, false)).toBe("Dawn's pawn reaches e8 and becomes a queen.");
    expect(moveLine("a", "p", "d7c8n", "r", true)).toBe("Dawn's pawn takes the rook on c8 and becomes a knight. Check.");
  });

  it("never carries a piece's voice", () => {
    const line = moveLine("a", "q", "d1h5", "p", false);
    for (const voice of allLines()) expect(line).not.toContain(voice);
  });
});

describe("voices", () => {
  it("never names a square, a move or a judgement of the position", () => {
    const hints = /\b[a-h][1-8]\b|\b(mate in|blunder|winning|losing|better|worse|advantage|threat|attack|defend|sacrifice|trap|fork|pin|skewer|check)\b/i;
    for (const line of allLines()) expect(line, line).not.toMatch(hints);
    expect(allLines().length).toBeGreaterThan(60);
  });

  it("does not repeat a line twice in a row", () => {
    const voice = makeVoice(() => 0);
    const first = voice("p", "cry");
    const second = voice("p", "cry");
    expect(first?.id).not.toBe(second?.id);
    expect(voice("p", "check")).toBeNull();
    expect(voice("start", "w")?.text).toMatch(/torches/);
  });

  it("stumbles only on an upset", () => {
    expect(underdog("p", "r")).toBe(true);
    expect(underdog("n", "q")).toBe(true);
    expect(underdog("q", "p")).toBe(false);
    expect(underdog("b", "n")).toBe(false);
  });
});

describe("replayPositions", () => {
  it("walks a game from the start, one position per move", () => {
    const game = ["e2e4", "e7e5", "f1c4", "b8c6", "d1h5", "g8f6", "h5f7"].map((uci) => ({ uci }));
    const positions = replayPositions(game)!;
    expect(positions).toHaveLength(8);
    expect(positions[0]).toBe(START_FEN);
    expect(positions[7]!.split(" ")[0]).toBe("r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR");
  });

  it("refuses a game with a move that does not apply", () => {
    expect(replayPositions([{ uci: "e2e5" }])).toBeNull();
  });
});
