// A port of realms/lib/duel/rules.gno. It must give the same legal moves and move text,
// which tests/duel/rules.test.ts checks against realms/lib/duel/fixtures.txt.
//
// The page uses it only to mark the squares a piece can reach, to offer promotion when it
// applies, and to refuse to sign a move the hall would refuse. It never ends a game:
// the hall's Board read does that.
//
// Squares run a1 = 0 to h8 = 63. Upper case is white, lower case black, "." is empty.

export type Side = "w" | "b";

export type Pos = {
  board: string[];
  turn: Side;
  castle: string;
  ep: number;
  half: number;
  full: number;
};

export type Move = {
  from: number;
  to: number;
  promo: string;
  cap: string;
  ep: boolean;
  castle: "" | "k" | "q";
  double: boolean;
};

const EMPTY = ".";
const knightSteps: [number, number][] = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const kingSteps: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const rookLines: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const bishopLines: [number, number][] = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

export function sideOf(piece: string): Side | "" {
  if (piece === EMPTY) return "";
  return piece >= "A" && piece <= "Z" ? "w" : "b";
}

export function kindOf(piece: string): string {
  return piece.toLowerCase();
}

const other = (side: Side): Side => (side === "w" ? "b" : "w");
const inside = (f: number, r: number) => f >= 0 && f < 8 && r >= 0 && r < 8;

export function squareName(sq: number): string {
  return String.fromCharCode(97 + (sq % 8)) + String.fromCharCode(49 + Math.floor(sq / 8));
}

export function squareOf(name: string): number | null {
  if (!/^[a-h][1-8]$/.test(name)) return null;
  return name.charCodeAt(0) - 97 + (name.charCodeAt(1) - 49) * 8;
}

/** Reads a full FEN. Returns null for anything the hall could not have written. */
export function fromFen(fen: string): Pos | null {
  const parts = fen.split(" ");
  if (parts.length !== 6) return null;
  const board = new Array<string>(64).fill(EMPTY);
  const ranks = parts[0]!.split("/");
  if (ranks.length !== 8) return null;
  for (let i = 0; i < 8; i++) {
    const r = 7 - i;
    let f = 0;
    for (const c of ranks[i]!) {
      if (/[1-8]/.test(c)) f += Number(c);
      else if (/[pnbrqkPNBRQK]/.test(c)) {
        if (f > 7) return null;
        board[r * 8 + f] = c;
        f++;
      } else return null;
    }
    if (f !== 8) return null;
  }
  const turn = parts[1];
  if (turn !== "w" && turn !== "b") return null;
  if (!/^(-|K?Q?k?q?)$/.test(parts[2]!) || parts[2] === "") return null;
  const castle = parts[2] === "-" ? "" : parts[2]!;
  let ep = -1;
  if (parts[3] !== "-") {
    const sq = squareOf(parts[3]!);
    if (sq === null) return null;
    ep = sq;
  }
  if (!/^\d+$/.test(parts[4]!) || !/^[1-9]\d*$/.test(parts[5]!)) return null;
  if (!board.includes("K") || !board.includes("k")) return null;
  return { board, turn, castle, ep, half: Number(parts[4]), full: Number(parts[5]) };
}

export function toFen(p: Pos): string {
  let out = "";
  for (let r = 7; r >= 0; r--) {
    let gap = 0;
    for (let f = 0; f < 8; f++) {
      const piece = p.board[r * 8 + f]!;
      if (piece === EMPTY) {
        gap++;
        continue;
      }
      if (gap > 0) {
        out += String(gap);
        gap = 0;
      }
      out += piece;
    }
    if (gap > 0) out += String(gap);
    if (r > 0) out += "/";
  }
  return `${out} ${p.turn} ${p.castle || "-"} ${p.ep >= 0 ? squareName(p.ep) : "-"} ${p.half} ${p.full}`;
}

function attacked(b: string[], sq: number, by: Side): boolean {
  const f = sq % 8;
  const r = Math.floor(sq / 8);
  const is = (ff: number, rr: number, kinds: string) => {
    const piece = b[rr * 8 + ff]!;
    return piece !== EMPTY && sideOf(piece) === by && kinds.includes(kindOf(piece));
  };
  for (const [df, dr] of knightSteps) if (inside(f + df, r + dr) && is(f + df, r + dr, "n")) return true;
  for (const [df, dr] of kingSteps) if (inside(f + df, r + dr) && is(f + df, r + dr, "k")) return true;
  for (const [lines, kinds] of [[rookLines, "rq"], [bishopLines, "bq"]] as const) {
    for (const [df, dr] of lines) {
      let ff = f + df;
      let rr = r + dr;
      while (inside(ff, rr)) {
        if (b[rr * 8 + ff] !== EMPTY) {
          if (is(ff, rr, kinds)) return true;
          break;
        }
        ff += df;
        rr += dr;
      }
    }
  }
  const pr = by === "b" ? r + 1 : r - 1;
  for (const df of [-1, 1]) if (inside(f + df, pr) && is(f + df, pr, "p")) return true;
  return false;
}

function kingSquare(b: string[], side: Side): number {
  return b.indexOf(side === "w" ? "K" : "k");
}

/** Whether the side to move is in check. */
export function inCheck(p: Pos): boolean {
  return attacked(p.board, kingSquare(p.board, p.turn), other(p.turn));
}

const move = (from: number, to: number, extra: Partial<Move> = {}): Move => ({ from, to, promo: "", cap: "", ep: false, castle: "", double: false, ...extra });

function pseudo(p: Pos): Move[] {
  const out: Move[] = [];
  const me = p.turn;
  const foe = other(me);
  const b = p.board;
  for (let sq = 0; sq < 64; sq++) {
    const piece = b[sq]!;
    if (sideOf(piece) !== me) continue;
    const f = sq % 8;
    const r = Math.floor(sq / 8);
    const kind = kindOf(piece);
    if (kind === "p") {
      const [dir, start, last] = me === "b" ? [-1, 6, 0] : [1, 1, 7];
      const push = (m: Move) => {
        if (Math.floor(m.to / 8) === last) {
          for (const promo of "qrbn") out.push({ ...m, promo });
          return;
        }
        out.push(m);
      };
      if (inside(f, r + dir) && b[(r + dir) * 8 + f] === EMPTY) {
        push(move(sq, (r + dir) * 8 + f));
        if (r === start && b[(r + 2 * dir) * 8 + f] === EMPTY) out.push(move(sq, (r + 2 * dir) * 8 + f, { double: true }));
      }
      for (const df of [-1, 1]) {
        if (!inside(f + df, r + dir)) continue;
        const to = (r + dir) * 8 + f + df;
        if (sideOf(b[to]!) === foe) push(move(sq, to, { cap: b[to]! }));
        else if (to === p.ep) out.push(move(sq, to, { cap: me === "b" ? "P" : "p", ep: true }));
      }
    } else if (kind === "n" || kind === "k") {
      for (const [df, dr] of kind === "k" ? kingSteps : knightSteps) {
        const ff = f + df;
        const rr = r + dr;
        if (!inside(ff, rr) || sideOf(b[rr * 8 + ff]!) === me) continue;
        const to = rr * 8 + ff;
        out.push(move(sq, to, b[to] !== EMPTY ? { cap: b[to]! } : {}));
      }
      if (kind === "k") appendCastles(out, p, sq);
    } else {
      const lines = kind === "r" ? rookLines : kind === "b" ? bishopLines : [...rookLines, ...bishopLines];
      for (const [df, dr] of lines) {
        let ff = f + df;
        let rr = r + dr;
        while (inside(ff, rr)) {
          const to = rr * 8 + ff;
          if (sideOf(b[to]!) === me) break;
          out.push(move(sq, to, b[to] !== EMPTY ? { cap: b[to]! } : {}));
          if (b[to] !== EMPTY) break;
          ff += df;
          rr += dr;
        }
      }
    }
  }
  return out;
}

function appendCastles(out: Move[], p: Pos, sq: number): void {
  const me = p.turn;
  const foe = other(me);
  const [home, kingRight, queenRight, rook] = me === "b" ? [60, "k", "q", "r"] : [4, "K", "Q", "R"];
  const b = p.board;
  if (sq !== home || attacked(b, home, foe)) return;
  if (p.castle.includes(kingRight) && b[home + 3] === rook && b[home + 1] === EMPTY && b[home + 2] === EMPTY &&
    !attacked(b, home + 1, foe) && !attacked(b, home + 2, foe)) {
    out.push(move(home, home + 2, { castle: "k" }));
  }
  if (p.castle.includes(queenRight) && b[home - 4] === rook && b[home - 1] === EMPTY && b[home - 2] === EMPTY && b[home - 3] === EMPTY &&
    !attacked(b, home - 1, foe) && !attacked(b, home - 2, foe)) {
    out.push(move(home, home - 2, { castle: "q" }));
  }
}

const drop = (rights: string, c: string) => rights.split("").filter((x) => x !== c).join("");

/** Plays a move the rules produced and returns the next position. */
export function apply(p: Pos, m: Move): Pos {
  const me = p.turn;
  const board = p.board.slice();
  const piece = p.board[m.from]!;
  board[m.to] = m.promo ? (me === "w" ? m.promo.toUpperCase() : m.promo) : piece;
  board[m.from] = EMPTY;
  if (m.ep) board[me === "w" ? m.to - 8 : m.to + 8] = EMPTY;
  if (m.castle === "k") {
    board[m.from + 1] = board[m.from + 3]!;
    board[m.from + 3] = EMPTY;
  } else if (m.castle === "q") {
    board[m.from - 1] = board[m.from - 4]!;
    board[m.from - 4] = EMPTY;
  }
  let rights = p.castle;
  if (piece === "K") rights = drop(drop(rights, "K"), "Q");
  if (piece === "k") rights = drop(drop(rights, "k"), "q");
  for (const [corner, right] of [[0, "Q"], [7, "K"], [56, "q"], [63, "k"]] as const) {
    if (m.from === corner || m.to === corner) rights = drop(rights, right);
  }
  return {
    board,
    turn: other(me),
    castle: rights,
    ep: m.double ? (m.from + m.to) / 2 : -1,
    half: kindOf(piece) === "p" || m.cap ? 0 : p.half + 1,
    full: me === "b" ? p.full + 1 : p.full,
  };
}

/** Every legal move for the side to move. */
export function legalMoves(p: Pos): Move[] {
  return pseudo(p).filter((m) => {
    const next = apply(p, m);
    return !attacked(next.board, kingSquare(next.board, p.turn), other(p.turn));
  });
}

/** Neither side can mate: kings alone, one minor piece, or bishops all on one colour of square. */
export function insufficient(p: Pos): boolean {
  const others: number[] = [];
  for (let sq = 0; sq < 64; sq++) if (p.board[sq] !== EMPTY && kindOf(p.board[sq]!) !== "k") others.push(sq);
  if (others.length === 0) return true;
  if (others.length === 1) return ["b", "n"].includes(kindOf(p.board[others[0]!]!));
  let colour = -1;
  for (const sq of others) {
    if (kindOf(p.board[sq]!) !== "b") return false;
    const c = ((sq % 8) + Math.floor(sq / 8)) % 2;
    if (colour >= 0 && c !== colour) return false;
    colour = c;
  }
  return true;
}

export function uciOf(m: Move): string {
  return squareName(m.from) + squareName(m.to) + m.promo;
}

/** A move's standard text, with + for check and # for mate. */
export function san(p: Pos, m: Move, legal: Move[]): string {
  const piece = p.board[m.from]!;
  let text = "";
  if (m.castle === "k") text = "O-O";
  else if (m.castle === "q") text = "O-O-O";
  else if (kindOf(piece) === "p") {
    if (m.cap) text = squareName(m.from)[0] + "x";
    text += squareName(m.to);
    if (m.promo) text += "=" + m.promo.toUpperCase();
  } else {
    text = kindOf(piece).toUpperCase();
    let sameFile = false;
    let sameRank = false;
    let rival = false;
    for (const o of legal) {
      if (o.to !== m.to || o.from === m.from || p.board[o.from] !== piece) continue;
      rival = true;
      if (o.from % 8 === m.from % 8) sameFile = true;
      if (Math.floor(o.from / 8) === Math.floor(m.from / 8)) sameRank = true;
    }
    if (rival) {
      const name = squareName(m.from);
      text += !sameFile ? name[0] : !sameRank ? name[1] : name;
    }
    if (m.cap) text += "x";
    text += squareName(m.to);
  }
  const next = apply(p, m);
  if (inCheck(next)) return text + (legalMoves(next).length === 0 ? "#" : "+");
  return text;
}

/** The squares the piece on `from` can move to, for marking the board. */
export function targetsFrom(p: Pos, from: number): number[] {
  return [...new Set(legalMoves(p).filter((m) => m.from === from).map((m) => m.to))];
}

/** Whether a move between the squares exists only as a promotion. */
export function needsPromotion(p: Pos, from: number, to: number): boolean {
  return legalMoves(p).some((m) => m.from === from && m.to === to && m.promo !== "");
}

export type MoveCheck = { ok: true; move: Move; san: string } | { ok: false; reason: string };

/**
 * Checks a move before it is signed, with the hall's own refusal sentences.
 * The turn and seat checks stay with the hall and the page; this only reads the position.
 */
export function checkMove(p: Pos, from: string, to: string, promo: string): MoveCheck {
  const a = squareOf(from);
  const b = squareOf(to);
  if (a === null || b === null) return { ok: false, reason: "Name squares from a1 to h8." };
  if (promo !== "" && !["q", "r", "b", "n"].includes(promo)) return { ok: false, reason: "Promote to a queen, rook, bishop or knight." };
  const legal = legalMoves(p);
  const found = legal.find((m) => m.from === a && m.to === b && m.promo === promo);
  if (found) return { ok: true, move: found, san: san(p, found, legal) };
  if (promo === "" && legal.some((m) => m.from === a && m.to === b && m.promo !== "")) return { ok: false, reason: "Choose a piece to promote to." };
  return { ok: false, reason: "That move is not legal." };
}
