// Keep this file in lockstep with ../puzzle.gno.
// The real app copies it in plan 20. Fixtures in ../fixtures.json must match both.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export const GENERATOR_VERSION = 1;

export const PALETTE: { name: string; hex: string }[] = [
  { name: "violet", hex: "#8b5cf6" },
  { name: "amber", hex: "#ffbf00" },
  { name: "copper", hex: "#b87333" },
  { name: "white", hex: "#f5f1e8" },
  { name: "teal", hex: "#0f766e" },
  { name: "rose", hex: "#e11d48" },
  { name: "indigo", hex: "#4338ca" },
  { name: "gold", hex: "#a16207" },
  { name: "sage", hex: "#4d7c0f" },
  { name: "slate", hex: "#475569" },
  { name: "coral", hex: "#f97316" },
  { name: "ivory", hex: "#e7e5e4" },
];

const LETTERS: Record<string, number[]> = {
  gentle: [4, 4, 5],
  standard: [4, 4, 5, 5, 6],
  hard: [5, 5, 6, 6, 7, 7, 8],
};

const SWITCHES: Record<string, number[]> = {
  gentle: [4, 4, 4],
  standard: [4, 4, 4, 5, 5],
  hard: [5, 5, 5, 6, 6, 6, 6],
};

export function loadWords(file: string): string[] {
  return readFileSync(file, "utf8").trim().split("\n");
}

export function digest(data: Uint8Array): Uint8Array {
  return new Uint8Array(createHash("sha256").update(data).digest());
}

function appendInt64(target: number[], n: number): void {
  let value = BigInt(n);
  for (let shift = 56n; shift >= 0n; shift -= 8n) {
    target.push(Number((value >> shift) & 0xffn));
  }
}

function concat(parts: Uint8Array[]): Uint8Array {
  const len = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(len);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function seed(salt: Uint8Array, runID: number, floor: number): Uint8Array {
  const bytes: number[] = [...salt];
  appendInt64(bytes, runID);
  appendInt64(bytes, floor);
  return digest(new Uint8Array(bytes));
}

export function openKey(): Uint8Array {
  return digest(new TextEncoder().encode("relay-worlds/open/v1"));
}

function beUint32(bytes: Uint8Array): number {
  return ((bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) >>> 0;
}

function take(stream: Uint8Array, offset: number): { draw: number; offset: number; stream: Uint8Array } {
  if (offset + 4 > stream.length) {
    stream = digest(stream);
    offset = 0;
  }
  return { draw: beUint32(stream.subarray(offset, offset + 4)), offset: offset + 4, stream };
}

function wordsOf(words: string[], length: number): string[] {
  return words.filter((word) => word.length === length);
}

export function generateCode(
  words: string[],
  seedBytes: Uint8Array,
  key: Uint8Array,
  tier: string,
  floor: number,
): { word: string; sequence: string[]; letters: string[]; colors: string[]; text: string } {
  const length = LETTERS[tier]![floor - 1]!;
  const material = digest(concat([seedBytes, key]));
  const pool = wordsOf(words, length);
  const word = pool[beUint32(material.subarray(0, 4)) % pool.length]!;
  const letters: string[] = [];
  for (const letter of word) {
    if (!letters.includes(letter)) letters.push(letter);
  }
  let stream = digest(concat([material, new TextEncoder().encode("palette")]));
  const idx = PALETTE.map((_, index) => index);
  let offset = 0;
  for (let i = idx.length - 1; i > 0; i -= 1) {
    const draw = take(stream, offset);
    stream = draw.stream;
    offset = draw.offset;
    const swap = draw.draw % (i + 1);
    const next = idx[i]!;
    idx[i] = idx[swap]!;
    idx[swap] = next;
  }
  const colors = letters.map((_, index) => PALETTE[idx[index]!]!.name);
  const sequence = [...word].map((letter) => colors[letters.indexOf(letter)]!);
  const text = `${word}|${sequence.join(",")}|${letters.map((letter, index) => `${letter}:${colors[index]}`).join(",")}`;
  return { word, sequence, letters, colors, text };
}

export function generateOrder(seedBytes: Uint8Array, word: string, count: number): number[] {
  let stream = digest(concat([seedBytes, new TextEncoder().encode(word)]));
  const items = Array.from({ length: count }, (_, index) => index + 1);
  let offset = 0;
  for (let i = count - 1; i > 0; i -= 1) {
    const draw = take(stream, offset);
    stream = draw.stream;
    offset = draw.offset;
    const swap = draw.draw % (i + 1);
    const next = items[i]!;
    items[i] = items[swap]!;
    items[swap] = next;
  }
  return items;
}

export function puzzleVersion(words: string[]): string {
  const exact =
    `relay-worlds/puzzle/v1\n${GENERATOR_VERSION}\n${words.join("")}\n` +
    PALETTE.map((swatch) => `${swatch.name} ${swatch.hex}\n`).join("");
  return createHash("sha256").update(exact).digest("hex");
}

export function switchCount(tier: string, floor: number): number {
  return SWITCHES[tier]![floor - 1]!;
}
