// Which music a page plays, and in which state (plan 32 §3). The score only reflects what the chain already shows.
import type { Progress } from "../chain/progress";

export type ScoreStyle = "hub" | "lantern" | "duel" | "orchard";

/** A world's style from its presentation kind. Every world without its own kind is Lantern's kind. */
export function styleFor(kind: string | undefined): ScoreStyle {
  return kind === "duel" ? "duel" : kind === "orchard" ? "orchard" : "lantern";
}

/** The state a run's progress alone gives. A world's own screen refines it during play. */
export function runState(style: ScoreStyle, p: Pick<Progress, "stage" | "floor" | "triesLeft" | "bank">): string {
  const { stage } = p;
  if (stage === "invitation") return "waiting";
  if (style === "duel") return stage === "duel" ? "dawn" : "end";
  if (style === "orchard") return stage === "orchard" ? "spring" : stage === "ended" ? "ended" : "harvest";
  if (stage === "ended") return "ended";
  if (stage === "finale" || stage === "guest" || stage === "complete") return "finale";
  if (p.bank.seat) return "bank";
  if (p.triesLeft === 1) return "lastTry";
  return p.floor >= 3 ? "deep" : "floor";
}

/** The Duel's state from its board: the game's end, a clock running out, check, or whose turn it is. */
export function duelState(board: { result: unknown; check: boolean; seat: string }, clock: { phase: string; left: number } | null): string {
  if (board.result) return "end";
  if (clock && (clock.phase !== "move" || clock.left < 10)) return "clock";
  if (board.check) return "check";
  return board.seat === "b" ? "dusk" : "dawn";
}

/** Orchard's state from its hillside: the time of year, and a warning when this season ends in bad weather. */
export function orchardState(h: { seat: string; season: number; almanac: { weather: string }[] }): string {
  if (!h.seat) return "harvest";
  const name = h.season <= 2 ? "spring" : h.season <= 6 ? "summer" : "autumn";
  const weather = h.almanac[h.season - 1]?.weather ?? "fair";
  return weather === "fair" ? name : `${name}-warn`;
}
