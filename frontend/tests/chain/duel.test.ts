import { describe, expect, it } from "vitest";
import { parseStandingOf, parseStandings } from "../../src/chain/board";
import { parseDuelBoard } from "../../src/chain/duel";
import { parseProgress, presentRun, runTab } from "../../src/chain/progress";
import { parseResult, resultLine } from "../../src/chain/record";
import { duelPaths, roomPaths } from "../../src/chain/rooms";

const A = "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5";
const B = "g1us8428u2a5satrlxzagqqa5m6vmuze025anjlj";

// The shape the hall's Board writes, field for field.
const board = {
  fen: "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2",
  turn: "w",
  seat: "a",
  check: false,
  moves: [
    { uci: "e2e4", san: "e4", captured: "" },
    { uci: "e7e5", san: "e5", captured: "" },
  ],
  clock: { move: 60, grace: 10, since: 1700000100, deadline: 1700000160, closes: 1700000170, now: 1700000120 },
  drawOffer: "",
  result: null,
};

const over = {
  ...board,
  fen: "rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3",
  seat: "",
  check: true,
  moves: [
    { uci: "f2f3", san: "f3", captured: "" },
    { uci: "e7e5", san: "e5", captured: "" },
    { uci: "g2g4", san: "g4", captured: "" },
    { uci: "d8h4", san: "Qh4#", captured: "" },
  ],
  result: { winner: "b", how: "mate", at: 1700000180 },
};

function progress(stage: string, detail: unknown) {
  return JSON.stringify({
    format: 3, world: "duel", runID: 4, tier: "standard", split: false, stage, floor: 1,
    seats: { a: A, b: B }, triesLeft: null, hintLevel: 0, budget: { start: 0, length: 0 },
    bank: { seat: "", floor: 0 }, banked: 0, failed: "", rank: 0,
    keys: { pubA: "", pubB: "", anchor: "", rekeySeat: "", rekeyPub: "", rekeySealed: "" },
    guests: [],
    floors: [{ missCode: 0, missSequence: 0, hintCode: 0, hintSequence: 0, codeHeight: 0, sequenceHeight: 0, key: "", detail }],
  });
}

describe("the Duel's board read", () => {
  it("reads a game in play", () => {
    const read = parseDuelBoard(JSON.stringify(board));
    expect(read.seat).toBe("a");
    expect(read.moves.map((move) => move.san)).toEqual(["e4", "e5"]);
    expect(read.clock.closes).toBe(1700000170);
    expect(read.result).toBeNull();
  });

  it("reads a finished game", () => {
    const read = parseDuelBoard(JSON.stringify(over));
    expect(read.result).toEqual({ winner: "b", how: "mate", at: 1700000180 });
    expect(read.seat).toBe("");
  });

  it("reads a capture and a promotion", () => {
    const read = parseDuelBoard(JSON.stringify({ ...board, moves: [{ uci: "b7a8q", san: "bxa8=Q+", captured: "r" }] }));
    expect(read.moves[0]).toEqual({ uci: "b7a8q", san: "bxa8=Q+", captured: "r" });
  });

  const refusals: [string, unknown][] = [
    ["not JSON", "{"],
    ["a short FEN", { ...board, fen: "8/8/8/8/8/8/8/8 w - - 0" }],
    ["a rank of nine files", { ...board, fen: board.fen.replace("8/4p3", "9/4p3") }],
    ["a turn that disagrees with the FEN", { ...board, turn: "b" }],
    ["an unknown seat", { ...board, seat: "c" }],
    ["a seat on a finished game", { ...over, seat: "a" }],
    ["no seat while the game is on", { ...board, seat: "" }],
    ["a bad move square", { ...board, moves: [{ uci: "e2e9", san: "e9", captured: "" }] }],
    ["a capital captured letter", { ...board, moves: [{ uci: "e4d5", san: "exd5", captured: "P" }] }],
    ["a clock whose deadline does not add up", { ...board, clock: { ...board.clock, deadline: 1 } }],
    ["a negative clock time", { ...board, clock: { ...board.clock, now: -1 } }],
    ["an unknown ending", { ...over, result: { winner: "b", how: "flag", at: 1 } }],
    ["a winner on a draw", { ...over, result: { winner: "a", how: "stalemate", at: 1 } }],
    ["no winner on a mate", { ...over, result: { winner: "", how: "mate", at: 1 } }],
    ["a draw offer from a stranger", { ...board, drawOffer: "x" }],
  ];
  it.each(refusals)("refuses %s", (_, value) => {
    expect(() => parseDuelBoard(typeof value === "string" ? value : JSON.stringify(value))).toThrow();
  });
});

describe("Duel progress", () => {
  it("keeps the board as the floor's detail and names the seat to move", () => {
    const read = parseProgress(progress("duel", board));
    expect(read.stage).toBe("duel");
    expect(parseDuelBoard(read.floors[0]!.detail).seat).toBe("a");
    expect(presentRun(read, "")).toEqual({ current: "custom", holder: "a", floorLine: "", sealed: false });
    expect(runTab(read, "a")).toBe("● Your move · Run 004");
    expect(runTab(read, "b")).toBe("");
  });

  it("moves to the finale once the game is over", () => {
    const read = parseProgress(progress("finale", over));
    expect(presentRun(read, "").current).toBe("finale");
  });

  it("reads an empty detail as none", () => {
    const read = parseProgress(progress("duel", {}));
    expect(read.floors[0]!.detail).toBe("");
    expect(presentRun(read, "").holder).toBeNull();
  });

  it("refuses a detail that is not an object", () => {
    expect(() => parseProgress(progress("duel", "board"))).toThrow("floor detail");
    expect(() => parseProgress(progress("duel", [1]))).toThrow("floor detail");
  });

  it("still reads a Lantern floor with no detail", () => {
    const read = parseProgress(progress("code", undefined).replace(',"detail":undefined', ""));
    expect(read.floors[0]!.detail).toBe("");
  });
});

describe("Duel rooms", () => {
  const lobby = "gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/duel/lobby/v1";
  it("finds the hall and the door beside the Lobby", () => {
    expect(duelPaths(lobby)).toEqual({
      hall: "gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/duel/hall/v1",
      vault: "gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/duel/vault/v1",
    });
    expect(duelPaths("gno.land/r/example/other/v1")).toBeNull();
    expect(roomPaths(lobby)?.signal.endsWith("/duel/signal/v1")).toBe(true);
  });
});

describe("Duel results and standings", () => {
  const result = {
    world: "duel", lobby: "gno.land/r/g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m/relay_worlds/duel/lobby/v1", runID: 4, tier: "standard", split: false,
    seats: { a: A, b: B }, banked: 0, reached: 1, outcome: "finished", failed: "", acceptedAt: 10, endedAt: 30, elapsed: 20,
    misses: 0, hints: 0, hintSum: 0, score: 0, floors: 1, points: 0, winner: "b", how: "mate", ranked: false, rank: 0,
  };

  it("names the winner and how", () => {
    const read = parseResult(JSON.stringify(result));
    expect(read.winner).toBe("b");
    expect(resultLine(read)).toBe("Player B won by checkmate.");
    expect(resultLine(parseResult(JSON.stringify({ ...result, winner: "", how: "repetition" })))).toBe("Drawn. The same position came three times.");
    expect(resultLine(parseResult(JSON.stringify({ ...result, winner: "b", how: "time" })), { a: "Dawn", b: "Dusk" })).toBe("Dusk won on time.");
  });

  it("refuses a winner without an ending", () => {
    expect(() => parseResult(JSON.stringify({ ...result, how: "" }))).toThrow("winner without an ending");
    expect(() => parseResult(JSON.stringify({ ...result, winner: "c" }))).toThrow();
  });

  it("reads the table of players", () => {
    const rows = parseStandings(JSON.stringify([{ rank: 1, player: A, wins: 2, draws: 1, losses: 0, points: 5 }]));
    expect(rows[0]).toEqual({ rank: 1, player: A, wins: 2, draws: 1, losses: 0, points: 5 });
    expect(parseStandings("[]")).toEqual([]);
    expect(parseStandingOf("{}")).toBeNull();
    expect(parseStandingOf(JSON.stringify({ rank: 0, player: B, wins: 0, draws: 0, losses: 2, points: 0 }))?.losses).toBe(2);
  });

  it("refuses a row whose points do not add up", () => {
    expect(() => parseStandings(JSON.stringify([{ rank: 1, player: A, wins: 2, draws: 1, losses: 0, points: 4 }]))).toThrow("do not add up");
    expect(() => parseStandings(JSON.stringify([{ rank: 1, player: "bob", wins: 0, draws: 0, losses: 0, points: 0 }]))).toThrow();
  });
});
