// Orchard's sentences for the places outside the hillside: run rows, the result line and the board.
import type { Hillside, OrchardRoom } from "../chain/orchard";
import type { RunResult } from "../chain/record";

/** A run row's state for one seat: whose turn it is, or the harvest once it is in. */
export function orchardRowLine(h: Pick<Hillside, "seat" | "harvest">, room: OrchardRoom, seat: "a" | "b"): string {
  if (room === "ended") return `Ended on the budget · harvest ${h.harvest}`;
  if (room === "finale" || h.seat === "") return `Harvest ${h.harvest}`;
  return h.seat === seat ? "Your turn to plant" : "Their turn";
}

/** The record's result for an Orchard run, in the world's words. A failed run is never ranked. */
export function harvestLine(result: Pick<RunResult, "outcome" | "points" | "elapsed" | "ranked" | "rank">): string {
  const blocks = `${result.elapsed} ${result.elapsed === 1 ? "block" : "blocks"}`;
  if (result.outcome === "failed") return `The block budget ran out before the harvest. ${result.points} in the basket after ${blocks}.`;
  const rank = result.ranked && result.rank > 0 ? ` Rank ${result.rank}.` : "";
  return `Harvest ${result.points}, in ${blocks}.${rank}`;
}
