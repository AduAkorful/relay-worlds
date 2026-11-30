// A practice hillside, played in the browser on both seats. It follows the realm's Plant
// (realms/kinds/orchard/hillside) with the rules port: nothing here is signed or sent.
import type { Hillside, Tree } from "../chain/orchard";
import { strike, total, yields } from "./rules";
import { generate, startHillside, type Drawn } from "./generate";

export const PLANTINGS = 16;

export type Practice = { hillside: Hillside; deck: Tree[]; drawn: number };

const TREES: Tree[] = ["apple", "cherry", "pine", "hive"];

/** The seat that plants at a 0-based planting, as the realm's SeatFor: odd seasons start with A. */
export function seatFor(turn: number): "a" | "b" {
  const season = Math.floor(turn / 2) + 1;
  const first = season % 2 === 0 ? "b" : "a";
  return turn % 2 === 0 ? first : first === "a" ? "b" : "a";
}

export async function newPractice(tierId: string, seed = crypto.getRandomValues(new Uint8Array(16))): Promise<Practice> {
  const drawn: Drawn = await generate(seed, tierId);
  const start = startHillside(drawn);
  return { hillside: start.hillside, deck: drawn.deck.map((k) => TREES[k - 1]!), drawn: start.drawn };
}

/** One planting by the seat whose turn it is. Returns the next state, or the realm's refusal. */
export function plant(state: Practice, packet: number, mound: number): Practice | string {
  const h = state.hillside;
  if (h.turn >= PLANTINGS) return "The harvest is in.";
  const seat = seatFor(h.turn);
  const hand = [...h.hands[seat]];
  if (packet < 0 || packet >= hand.length) return "Choose a seed packet from your pouch.";
  if (mound < 0 || mound >= h.mounds.length) return "There is no such mound.";
  if (h.mounds[mound]!.tree !== "") return "That mound is already planted.";
  let mounds = h.mounds.map((m, i) => (i === mound ? { ...m, tree: hand[packet]! } : { ...m }));
  hand.splice(packet, 1);
  let drawn = state.drawn;
  if (drawn < state.deck.length) hand.push(state.deck[drawn++]!);
  const turn = h.turn + 1;
  const reports = [...h.reports];
  if (turn % 2 === 0) {
    const struck = strike(mounds, h.almanac[turn / 2 - 1]!);
    mounds = struck.plots;
    reports.push(struck.report);
  }
  const grown = yields(mounds);
  mounds = mounds.map((m, i) => ({ ...m, grown: grown[i]! }));
  const done = turn >= PLANTINGS;
  return {
    deck: state.deck,
    drawn,
    hillside: {
      ...h,
      turn,
      season: Math.min(8, Math.floor(turn / 2) + 1),
      seat: done ? "" : seatFor(turn),
      mounds,
      hands: { ...h.hands, [seat]: hand },
      bag: state.deck.length - drawn,
      reports,
      harvest: total(mounds),
      harvestedAt: done ? 1 : 0,
    },
  };
}
