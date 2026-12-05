// Lantern's floor puzzle: the seat that acts describes, the seat with the ledger solves.
// The answers are the realm's v1 word and order, so nothing on chain changes. What each seat sees
// is drawn here, in the browser, from a stream seeded by the floor seed and the word. Both browsers
// run the same code on the same inputs, so both halves always agree. Change CLUE_VERSION only with
// a new world: partners on two builds would otherwise see halves that disagree.
import type { Clue } from "../chain/clue";
import { WORDS } from "./generated/words";
import { PALETTE, sha256 } from "./generate";

export const CLUE_VERSION = 1;

const VOWELS = "AEIOU";
const ORD = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth"];
export const ETCHINGS = ["moth", "star", "key", "moon"] as const;
export type Etching = (typeof ETCHINGS)[number];

/** How hard each floor is, per tier. Letters and switches are the chain's; these are what the app adds. */
type Difficulty = {
  signals: number;
  dark: number;
  exact: number;
  extra: number;
  relations: boolean;
  etch: number;
  refs: ("colour" | "etch" | "place")[];
  types: InstructionKind[];
};

type TierTable = { signals: number[]; dark: number[]; exact: number; extra: number; relations: boolean; etch: number[]; refs: Difficulty["refs"]; types: InstructionKind[] };

const TIERS: Record<string, TierTable> = {
  gentle: { signals: [5, 5, 6], dark: [0, 0, 0], exact: 1, extra: 1, relations: false, etch: [0, 1, 1], refs: ["colour", "etch"], types: ["abs", "before", "after"] },
  standard: { signals: [6, 6, 7, 8, 8], dark: [0, 0, 1, 1, 1], exact: 0, extra: 0, relations: true, etch: [1, 2, 2, 2, 3], refs: ["colour", "etch", "place"], types: ["abs", "before", "after", "ends", "next"] },
  hard: { signals: [8, 8, 9, 9, 10, 10, 10], dark: [1, 1, 1, 2, 2, 2, 2], exact: 0, extra: 0, relations: true, etch: [2, 2, 3, 3, 3, 4, 4], refs: ["colour", "etch", "place"], types: ["before", "after", "ends", "next", "endfirst"] },
};

/** A tier's difficulty on one floor. An unknown tier plays as Standard; a floor past the table plays as its last row. */
export function difficulty(tierId: string, floor: number): Difficulty {
  const t = TIERS[tierId] ?? TIERS.standard!;
  const at = (list: number[]) => list[Math.min(Math.max(floor - 1, 0), list.length - 1)] ?? 0;
  return { signals: at(t.signals), dark: at(t.dark), exact: t.exact, extra: t.extra, relations: t.relations, etch: at(t.etch), refs: t.refs, types: t.types };
}

// ---------- The random stream ----------

/** sfc32 from the first 16 bytes of a digest: fast, synchronous, and the same in every browser. */
export function streamOf(digest: Uint8Array): () => number {
  const word = (i: number) => ((digest[i]! << 24) | (digest[i + 1]! << 16) | (digest[i + 2]! << 8) | digest[i + 3]!) >>> 0;
  let a = word(0), b = word(4), c = word(8), d = word(12);
  const next = () => {
    const t = (((a + b) >>> 0) + d) >>> 0;
    d = (d + 1) >>> 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) >>> 0;
    c = ((c << 21) | (c >>> 11)) >>> 0;
    c = (c + t) >>> 0;
    return t / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();
  return next;
}

async function streamFor(seed: Uint8Array, word: string, label: string): Promise<() => number> {
  const tail = new TextEncoder().encode(`${word}|${label}|${CLUE_VERSION}`);
  const body = new Uint8Array(seed.length + tail.length);
  body.set(seed);
  body.set(tail, seed.length);
  return streamOf(await sha256(body));
}

function shuffle<T>(items: readonly T[], r: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

// ---------- Room 1: the lamps ----------

/** A note in the ledger about the letter one colour stands for. */
export type Note =
  | { kind: "is"; colour: string; letter: string }
  | { kind: "vowel" | "consonant" | "low" | "high"; colour: string }
  | { kind: "before" | "after"; colour: string; other: string };

/** The lamps room: one lamp per letter (null when dark), the signals in the ledger, and its notes. */
export type LampsPuzzle = { lamps: (string | null)[]; signals: string[]; notes: Note[]; strikes: string[] };

function noteHolds(note: Note, letterOf: Map<string, string>): boolean {
  const letter = letterOf.get(note.colour);
  if (letter === undefined) return false;
  switch (note.kind) {
    case "is": return letter === note.letter;
    case "vowel": return VOWELS.includes(letter);
    case "consonant": return !VOWELS.includes(letter);
    case "low": return letter <= "M";
    case "high": return letter > "M";
    case "before": { const other = letterOf.get(note.other); return other !== undefined && letter < other; }
    case "after": { const other = letterOf.get(note.other); return other !== undefined && letter > other; }
  }
}

/**
 * Does a signal fit what the lamps show and what the notes say? Each colour is one letter, the
 * same every time; two colours are never the same letter; a dark lamp could be any letter.
 */
export function fits(signal: string, lamps: (string | null)[], notes: Note[]): boolean {
  if (signal.length !== lamps.length) return false;
  const letterOf = new Map<string, string>();
  const taken = new Set<string>();
  for (let i = 0; i < lamps.length; i++) {
    const colour = lamps[i];
    if (!colour) continue;
    const letter = signal[i]!;
    const known = letterOf.get(colour);
    if (known !== undefined) { if (known !== letter) return false; continue; }
    if (taken.has(letter)) return false;
    letterOf.set(colour, letter);
    taken.add(letter);
  }
  return notes.every((note) => noteHolds(note, letterOf));
}

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function noteText(note: Note): string {
  const name = cap(note.colour);
  switch (note.kind) {
    case "is": return `${name} is ${note.letter}.`;
    case "vowel": return `${name} is a vowel.`;
    case "consonant": return `${name} is not a vowel.`;
    case "low": return `${name} is between A and M.`;
    case "high": return `${name} is between N and Z.`;
    case "before": return `${name} comes before ${note.other} in the alphabet.`;
    case "after": return `${name} comes after ${note.other} in the alphabet.`;
  }
}

function subsets(n: number, k: number): number[][] {
  const out: number[][] = [];
  const go = (start: number, acc: number[]) => {
    if (acc.length === k) { out.push(acc); return; }
    for (let i = start; i < n; i++) go(i + 1, [...acc, i]);
  };
  go(0, []);
  return out;
}

/** One try at the lamps room for this word, or null when the draw can't make a fair floor. */
function tryLamps(r: () => number, word: string, sequence: string[], d: Difficulty, dark: number): LampsPuzzle | null {
  const sameLength = WORDS.filter((w) => w.length === word.length && w !== word);
  // Dark lamps go where they leave the most signals the lamps alone can't rule out.
  let best: { shown: (string | null)[]; count: number } | null = null;
  for (const hide of subsets(word.length, dark)) {
    const shown = sequence.map((colour, i) => (hide.includes(i) ? null : colour));
    const count = sameLength.filter((w) => fits(w, shown, [])).length + r() * 0.5;
    if (!best || count > best.count) best = { shown, count };
  }
  const lamps = best!.shown;
  const lit = [...new Set(lamps.filter((c): c is string => c !== null))];
  const letterOf = new Map(lit.map((colour) => [colour, word[sequence.indexOf(colour)]!]));
  const all: Note[] = [];
  for (const colour of lit) {
    const letter = letterOf.get(colour)!;
    all.push({ kind: "is", colour, letter });
    all.push({ kind: VOWELS.includes(letter) ? "vowel" : "consonant", colour });
    all.push({ kind: letter <= "M" ? "low" : "high", colour });
    if (d.relations) for (const other of lit) if (other !== colour) all.push({ kind: letter < letterOf.get(other)! ? "before" : "after", colour, other });
  }
  // A note that names a letter gives most of the answer away, so only a few tiers allow one.
  let exact = 0;
  const allowed = shuffle(all, r).filter((note) => note.kind !== "is" || exact++ < d.exact);
  // Signals: the word and the nearest decoys, the ones the lamps alone can't rule out first.
  const pool = sameLength.filter((w) => !fits(w, lamps, allowed)).map((w) => ({
    w,
    pattern: fits(w, lamps, []),
    score: (fits(w, lamps, []) ? 100 : 0) + allowed.filter((note) => fits(w, lamps, [note])).length + r() * 3,
  })).sort((a, b) => b.score - a.score);
  const decoys = shuffle(pool.slice(0, d.signals * 2), r).slice(0, d.signals - 1);
  if (decoys.length === 0) return null;
  // The lamps alone must not decide, so at least one decoy fits them.
  if (!decoys.some((x) => x.pattern)) {
    if (!pool[0]?.pattern) return null;
    decoys[decoys.length - 1] = pool[0];
  }
  const signals = shuffle([word, ...decoys.map((x) => x.w)], r);
  const only = (notes: Note[]) => signals.filter((w) => fits(w, lamps, notes)).length === 1;
  let notes = allowed;
  for (const note of shuffle(notes, r)) {
    const without = notes.filter((n) => n !== note);
    if (only(without)) notes = without;
  }
  const spare = shuffle(all.filter((n) => !notes.includes(n) && n.kind !== "is"), r).slice(0, Math.max(d.extra, 2 - notes.length));
  const place = (n: Note) => lamps.indexOf(n.colour) * 10 + ["is", "vowel", "consonant", "low", "high", "before", "after"].indexOf(n.kind);
  notes = [...notes, ...spare].sort((a, b) => place(a) - place(b));
  const strikes = shuffle(signals.filter((w) => w !== word), r);
  return { lamps, signals, notes, strikes };
}

/** The lamps room from a stream. Exported for tests; the app calls `makeLamps`. */
export function lampsFrom(r: () => number, word: string, sequence: string[], d: Difficulty): LampsPuzzle {
  // A word with few look-alikes may need a darker lantern to have any decoy at all.
  for (let attempt = 0; attempt < 60; attempt++) {
    const dark = Math.min(word.length - 1, d.dark + Math.floor(attempt / 10));
    const made = tryLamps(r, word, sequence, d, dark);
    if (made) return made;
  }
  throw new Error("This floor's lamps could not be drawn.");
}

/** The lamps room for a floor. `sequence` is the v1 colour of each letter. */
export async function makeLamps(seed: Uint8Array, word: string, sequence: string[], tierId: string, floor: number): Promise<LampsPuzzle> {
  return lampsFrom(await streamFor(seed, word, "lantern-lamps"), word, sequence, difficulty(tierId, floor));
}

// ---------- Room 2: the levers ----------

export type Lever = { colour: string; etch: Etching | null };
export type Ref = { pos: number; text: string };
export type InstructionKind = "abs" | "before" | "after" | "ends" | "next" | "endfirst";

/** One of the keeper's instructions about the order. `pos` and `k` are 1-based place and 0-based step. */
export type Instruction =
  | { kind: "abs"; a: Ref; k: number }
  | { kind: "notfirst" | "notlast"; a: Ref }
  | { kind: "before" | "after"; a: Ref; b: Ref }
  | { kind: "next"; a: Ref; k: number }
  | { kind: "endfirst" | "endlast" };

export type LeversPuzzle = { levers: Lever[]; instructions: Instruction[] };

/** Does an order (the lever places in the order thrown) keep this instruction? */
export function keeps(order: number[], ins: Instruction, count: number): boolean {
  const step = (pos: number) => order.indexOf(pos);
  switch (ins.kind) {
    case "abs": return order[ins.k] === ins.a.pos;
    case "notfirst": return order[0] !== ins.a.pos;
    case "notlast": return order[count - 1] !== ins.a.pos;
    case "before": return step(ins.a.pos) < step(ins.b.pos);
    case "after": return step(ins.a.pos) === step(ins.b.pos) + 1;
    case "next": return Math.abs((order[ins.k] ?? 0) - ins.a.pos) === 1;
    case "endfirst": return order[0] === 1 || order[0] === count;
    case "endlast": return order[count - 1] === 1 || order[count - 1] === count;
  }
}

export function instructionText(ins: Instruction): string {
  switch (ins.kind) {
    case "abs": return `Throw ${ins.a.text} ${ORD[ins.k]}.`;
    case "notfirst": return `Don't throw ${ins.a.text} first.`;
    case "notlast": return `Don't throw ${ins.a.text} last.`;
    case "before": return `Throw ${ins.a.text} before ${ins.b.text}.`;
    case "after": return `Throw ${ins.a.text} right after ${ins.b.text}.`;
    case "next": return `The ${ORD[ins.k]} lever you throw is next to ${ins.a.text}.`;
    case "endfirst": return "The first lever you throw is at one end of the row.";
    case "endlast": return "The last lever you throw is at one end of the row.";
  }
}

export function orders(count: number): number[][] {
  const out: number[][] = [];
  const go = (p: number[], left: number[]) => {
    if (!left.length) { out.push(p); return; }
    left.forEach((x, i) => go([...p, x], left.filter((_, j) => j !== i)));
  };
  go([], Array.from({ length: count }, (_, i) => i + 1));
  return out;
}

function tryLevers(r: () => number, order: number[], d: Difficulty, types: InstructionKind[]): LeversPuzzle | null {
  const n = order.length;
  const colours = shuffle(PALETTE.map((p) => p.name), r).slice(0, n);
  const etch: (Etching | null)[] = Array(n).fill(null);
  shuffle([...Array(n).keys()], r).slice(0, Math.min(d.etch, ETCHINGS.length)).forEach((i, k) => { etch[i] = ETCHINGS[k]!; });
  const levers = colours.map((colour, i) => ({ colour, etch: etch[i] ?? null }));
  const refs: Ref[] = [];
  levers.forEach((lever, i) => {
    if (d.refs.includes("colour")) refs.push({ pos: i + 1, text: `the ${lever.colour} lever` });
    if (d.refs.includes("etch") && lever.etch) refs.push({ pos: i + 1, text: `the ${lever.etch} lever` });
  });
  if (d.refs.includes("place")) refs.push({ pos: 1, text: "the leftmost lever" }, { pos: n, text: "the rightmost lever" });
  const bank: Instruction[] = [];
  for (const a of refs) {
    if (types.includes("abs")) for (let k = 0; k < n; k++) bank.push({ kind: "abs", a, k });
    if (types.includes("ends")) bank.push({ kind: "notfirst", a }, { kind: "notlast", a });
    for (const b of refs) {
      if (a.pos === b.pos) continue;
      if (types.includes("before")) bank.push({ kind: "before", a, b });
      if (types.includes("after")) bank.push({ kind: "after", a, b });
    }
    if (types.includes("next")) for (let k = 0; k < n; k++) if (a.pos !== order[k]) bank.push({ kind: "next", a, k });
  }
  if (types.includes("endfirst")) bank.push({ kind: "endfirst" }, { kind: "endlast" });
  const all = orders(n);
  let alive = all;
  let chosen: Instruction[] = [];
  for (const ins of shuffle(bank.filter((i) => keeps(order, i, n)), r)) {
    const next = alive.filter((p) => keeps(p, ins, n));
    if (next.length < alive.length) { chosen.push(ins); alive = next; }
    if (alive.length === 1) break;
  }
  if (alive.length !== 1) return null;
  // Then drop any instruction the others already imply, so each one left matters.
  for (const ins of shuffle(chosen, r)) {
    const without = chosen.filter((i) => i !== ins);
    if (all.filter((p) => without.every((i) => keeps(p, i, n))).length === 1) chosen = without;
  }
  return { levers, instructions: chosen };
}

/** The levers room from a stream. Exported for tests; the app calls `makeLevers`. */
export function leversFrom(r: () => number, order: number[], d: Difficulty): LeversPuzzle {
  for (let attempt = 0; attempt < 20; attempt++) {
    const made = tryLevers(r, order, d, attempt < 10 ? d.types : [...d.types, "abs"]);
    if (made) return made;
  }
  throw new Error("This floor's levers could not be drawn.");
}

/** The levers room for a floor. `order` is the v1 order, the lever places in the order thrown. */
export async function makeLevers(seed: Uint8Array, word: string, order: number[], tierId: string, floor: number): Promise<LeversPuzzle> {
  return leversFrom(await streamFor(seed, word, "lantern-levers"), order, difficulty(tierId, floor));
}

// ---------- A whole floor ----------

/** A floor as the app draws it: the v1 clue, and the puzzle each room adds. */
export type FloorClue = Clue & { lamps?: LampsPuzzle; levers?: LeversPuzzle };

/** Adds the lamps room, and the levers room once the order is known, to a v1 clue. */
export async function withPuzzles(clue: Clue, seed: Uint8Array, tierId: string, floor: number): Promise<FloorClue> {
  const lamps = await makeLamps(seed, clue.word, clue.sequence, tierId, floor);
  const levers = clue.order.length > 0 ? await makeLevers(seed, clue.word, clue.order, tierId, floor) : undefined;
  return { ...clue, lamps, levers };
}

/** What a hint at this level says in the room the pair is in. */
export function floorHint(clue: FloorClue, room: "code" | "sequence", level: number): string {
  if (room === "code") return clue.lamps ? lampsHint(clue.lamps, level, clue.word) : "";
  return clue.levers ? leversHint(clue.levers, level, clue.order) : "";
}

// ---------- Hints: the realm records the level, the app says what it means ----------

/** The signals a code hint has struck out of the ledger: a third, then all but one. */
export function struckBy(puzzle: LampsPuzzle, level: number): string[] {
  if (level < 1) return [];
  const wrong = puzzle.strikes.length;
  const count = level === 1 ? Math.max(1, Math.round(wrong / 3)) : Math.max(0, wrong - 1);
  return puzzle.strikes.slice(0, count);
}

/** How many levers a switch hint names, from the first: one, then half, then all but the last two. */
export function leversNamed(count: number, level: number): number {
  if (level < 1) return 0;
  const half = Math.max(1, Math.floor(count / 2));
  if (level === 1) return 1;
  if (level === 2) return half;
  return Math.min(count - 1, Math.max(half + 1, count - 2));
}

export function lampsHint(puzzle: LampsPuzzle, level: number, word: string): string {
  if (level < 1) return "";
  const struck = struckBy(puzzle, level);
  if (level === 1) return `The keeper struck out ${struck.join(", ")}.`;
  const left = puzzle.signals.filter((w) => !struck.includes(w));
  const two = `Tonight's signal is ${left.join(" or ")}.`;
  return level === 2 ? two : `${two} It starts with ${word[0] ?? ""}.`;
}

export function leversHint(puzzle: LeversPuzzle, level: number, order: number[]): string {
  const named = leversNamed(order.length, level);
  if (named < 1) return "";
  const colours = order.slice(0, named).map((pos) => puzzle.levers[pos - 1]?.colour ?? "");
  if (named === 1) return `Throw the ${colours[0]} lever first.`;
  return `Throw these first, in this order: ${colours.join(", ")}.`;
}
