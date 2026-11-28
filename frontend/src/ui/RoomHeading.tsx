import type { RoomDef } from "../worlds/types";

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

/** A small count, spelled, for headings the shell fills in. */
export function numberWord(count: number): string {
  return WORDS[count] ?? String(count);
}

/** A room's chapter numeral, from its place in the world's relay. */
export function roomNumeral(index: number): string {
  return NUMERALS[index] ?? String(index + 1);
}

/** The world's written heading for a room. The middle part is set in the display italic. */
export function RoomHeading({ parts, count }: { parts: RoomDef["heading"]; count?: number }) {
  const word = count ? numberWord(count) : "";
  const filled = parts.map((part) => (part ?? "").replaceAll("{n}", word).replace(/ {2,}/g, " "));
  return <>{filled[0]}{filled[1] && <em>{filled[1]}</em>}{filled[2]}</>;
}
