import { describe, expect, it } from "vitest";
import fixtures from "../../../realms/lib/duel/fixtures.txt?raw";
import gnoTest from "../../../realms/lib/duel/duel_test.gno?raw";
import { apply, checkMove, fromFen, inCheck, insufficient, legalMoves, needsPromotion, san, squareOf, targetsFrom, toFen, uciOf, type Pos } from "../../src/duel/rules";

function perft(p: Pos, depth: number): number {
  const moves = legalMoves(p);
  if (depth === 1) return moves.length;
  return moves.reduce((n, m) => n + perft(apply(p, m), depth - 1), 0);
}

function play(p: Pos, ...moves: string[]): { pos: Pos; sans: string[] } {
  const sans: string[] = [];
  for (const text of moves) {
    const result = checkMove(p, text.slice(0, 2), text.slice(2, 4), text.slice(4));
    if (!result.ok) throw new Error(`${text} is not legal in ${toFen(p)}: ${result.reason}`);
    sans.push(result.san);
    p = apply(p, result.move);
  }
  return { pos: p, sans };
}

const start = fromFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")!;

describe("the fixtures from the Gno rules", () => {
  it("are the file the Gno test pins", async () => {
    const digest = /const fixtureDigest = "([0-9a-f]{64})"/.exec(gnoTest)?.[1];
    expect(digest).toBeTruthy();
    const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(fixtures)));
    expect([...sum].map((b) => b.toString(16).padStart(2, "0")).join("")).toBe(digest);
  });

  const lines = fixtures.trim().split("\n");
  it("cover every position the Gno test lists", () => {
    expect(lines.length).toBe(16);
  });

  it.each(lines.map((line) => [line.split("|")[1]!, line]))("match for %s", (fen, line) => {
    const fields = Object.fromEntries(line.split("|").slice(2).map((part) => [part.slice(0, part.indexOf("=")), part.slice(part.indexOf("=") + 1)]));
    const p = fromFen(fen);
    expect(p).not.toBeNull();
    expect(toFen(p!)).toBe(fen);
    expect(String(inCheck(p!))).toBe(fields.check);
    expect(String(insufficient(p!))).toBe(fields.insufficient);
    expect(String(perft(p!, 2))).toBe(fields.perft2);
    const legal = legalMoves(p!);
    const moves = legal.map((m) => `${uciOf(m)} ${san(p!, m, legal)}`).sort();
    expect(moves.join(",")).toBe(fields.moves);
  });
});

describe("checking a move before signing", () => {
  it("plays a game to mate with the hall's move text", () => {
    const { pos, sans } = play(start, "e2e4", "e7e5", "f1c4", "b8c6", "d1h5", "g8f6", "h5f7");
    expect(sans.join(" ")).toBe("e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#");
    expect(legalMoves(pos)).toHaveLength(0);
    expect(toFen(pos)).toBe("r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4");
  });

  it("keeps the move clock and the en passant square as the hall writes them", () => {
    expect(toFen(play(start, "g1f3").pos)).toBe("rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 1 1");
    expect(toFen(play(start, "e2e4").pos)).toBe("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1");
  });

  it("refuses in the hall's words", () => {
    expect(checkMove(start, "e2", "e5", "")).toEqual({ ok: false, reason: "That move is not legal." });
    expect(checkMove(start, "e9", "e4", "")).toEqual({ ok: false, reason: "Name squares from a1 to h8." });
    expect(checkMove(start, "e2", "e4", "k")).toEqual({ ok: false, reason: "Promote to a queen, rook, bishop or knight." });
    expect(checkMove(start, "e2", "e4", "q")).toEqual({ ok: false, reason: "That move is not legal." });
    const promo = fromFen("8/4P3/8/8/8/8/k7/4K3 w - - 0 1")!;
    expect(checkMove(promo, "e7", "e8", "")).toEqual({ ok: false, reason: "Choose a piece to promote to." });
    expect(needsPromotion(promo, squareOf("e7")!, squareOf("e8")!)).toBe(true);
    const done = checkMove(promo, "e7", "e8", "n");
    expect(done.ok && done.san).toBe("e8=N");
  });

  it("marks where a piece can go", () => {
    expect(targetsFrom(start, squareOf("g1")!).sort()).toEqual([squareOf("f3")!, squareOf("h3")!].sort());
    expect(targetsFrom(start, squareOf("e1")!)).toEqual([]);
  });

  it("refuses a position the hall could not have written", () => {
    expect(fromFen("8/8/8/8/8/8/8/8 w - - 0 1")).toBeNull();
    expect(fromFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -")).toBeNull();
    expect(fromFen("rnbqkbnr/pppppppp/9/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")).toBeNull();
  });
});
