import { WORDS } from "./generated/words";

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

export type FloorCode = {
  word: string;
  sequence: string[];
  letters: string[];
  colors: string[];
  text: string;
};

export async function sha256(data: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", copy));
}

export async function floorSeed(salt: string, runId: number, floor: number): Promise<Uint8Array> {
  const text = new TextEncoder().encode(salt);
  const body = new Uint8Array(text.length + 16);
  body.set(text);
  const view = new DataView(body.buffer);
  view.setBigUint64(text.length, BigInt(runId));
  view.setBigUint64(text.length + 8, BigInt(floor));
  return sha256(body);
}

export async function openKey(): Promise<Uint8Array> {
  return sha256(new TextEncoder().encode("relay-worlds/open/v1"));
}

export async function generateCode(seedBytes: Uint8Array, key: Uint8Array, letters: number): Promise<FloorCode> {
  const material = await sha256(concat(seedBytes, key));
  const pool = WORDS.filter((word) => word.length === letters);
  if (pool.length === 0) throw new Error("No words of that length.");
  const word = pool[beUint32(material.subarray(0, 4)) % pool.length] ?? "";
  const shown: string[] = [];
  for (const letter of word) if (!shown.includes(letter)) shown.push(letter);
  const colors = await assign(shown, material);
  const sequence = [...word].map((letter) => colors[shown.indexOf(letter)] ?? "");
  const text = `${word}|${sequence.join(",")}|${shown.map((letter, index) => `${letter}:${colors[index]}`).join(",")}`;
  return { word, sequence, letters: shown, colors, text };
}

export async function generateOrder(seedBytes: Uint8Array, word: string, count: number): Promise<number[]> {
  let stream = await sha256(concat(seedBytes, new TextEncoder().encode(word)));
  const items = Array.from({ length: count }, (_, index) => index + 1);
  let offset = 0;
  for (let i = count - 1; i > 0; i -= 1) {
    const draw = await take(stream, offset);
    stream = draw.stream;
    offset = draw.offset;
    const swap = draw.draw % (i + 1);
    const next = items[i] ?? 0;
    items[i] = items[swap] ?? 0;
    items[swap] = next;
  }
  return items;
}

export async function puzzleVersion(): Promise<string> {
  const exact = `relay-worlds/puzzle/v1\n${GENERATOR_VERSION}\n${WORDS.join("")}\n${PALETTE.map((swatch) => `${swatch.name} ${swatch.hex}\n`).join("")}`;
  return hex(await sha256(new TextEncoder().encode(exact)));
}

export function hintSentence(room: "code" | "sequence", level: number, word: string, order: number[]): string {
  if (level < 1) return "";
  if (room === "sequence") {
    if (level === 1) return "The order was shown to the player who solved the code.";
    if (level === 2) return `The first switch is ${order[0] ?? ""}.`;
    const half = Math.max(1, Math.ceil(order.length / 2));
    return `The first half of the order is ${order.slice(0, half).join(" ")}.`;
  }
  if (level === 1) return "Read each colour against the legend, in order.";
  if (level === 2) return `The first letter is ${word[0] ?? ""}.`;
  const half = Math.max(1, Math.ceil(word.length / 2));
  return `The first half is ${word.slice(0, half)}.`;
}

async function assign(letters: string[], material: Uint8Array): Promise<string[]> {
  let stream = await sha256(concat(material, new TextEncoder().encode("palette")));
  const idx = PALETTE.map((_, index) => index);
  let offset = 0;
  for (let i = idx.length - 1; i > 0; i -= 1) {
    const draw = await take(stream, offset);
    stream = draw.stream;
    offset = draw.offset;
    const swap = draw.draw % (i + 1);
    const next = idx[i] ?? 0;
    idx[i] = idx[swap] ?? 0;
    idx[swap] = next;
  }
  return letters.map((_, index) => PALETTE[idx[index] ?? 0]?.name ?? "");
}

async function take(stream: Uint8Array, offset: number): Promise<{ draw: number; offset: number; stream: Uint8Array }> {
  if (offset + 4 > stream.length) {
    stream = await sha256(stream);
    offset = 0;
  }
  return { draw: beUint32(stream.subarray(offset, offset + 4)), offset: offset + 4, stream };
}

function beUint32(bytes: Uint8Array): number {
  return ((bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) >>> 0;
}

function concat(left: Uint8Array, right: Uint8Array): Uint8Array {
  const out = new Uint8Array(left.length + right.length);
  out.set(left);
  out.set(right, left.length);
  return out;
}

function hex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
