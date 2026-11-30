import { useEffect, useState } from "react";
import { readDuelBoard } from "../chain/duel";
import { readOrchardRow } from "../chain/orchard";
import { duelPaths, orchardPaths } from "../chain/rooms";
import type { ListedRun } from "../chain/runs";
import type { AppConfig } from "../config";
import { armyLine, stateLine } from "../duel/words";
import { orchardRowLine } from "../orchard/words";
import { Baton, WorldScope } from "../worlds/context";
import { presentationFor } from "../worlds/registry";

/** `config` and `lobby` let a Duel or Orchard row read whose turn it is, or how it ended. Without them it shows the tier. */
export function RunRow({ row, name, config, lobby }: { row: ListedRun; name: string; config?: AppConfig; lobby?: string }) {
  const world = presentationFor(row.world);
  const duel = world?.kind === "duel";
  const orchard = world?.kind === "orchard";
  const duelState = useDuelState(duel && row.accepted ? config : undefined, lobby ?? "", row);
  const orchardState = useOrchardState(orchard && row.accepted ? config : undefined, lobby ?? "", row);
  const state = duel ? duelState : orchardState;
  const summary = !row.accepted ? "Waiting for a partner"
    : duel ? `${label(row.tier)} · ${state || "Reading the board…"}`
      : orchard ? `${label(row.tier)} · ${state || "Reading the hillside…"}`
        : label(row.tier);
  const seat = duel ? `${row.seat === "a" ? "Player A" : "Player B"} · ${armyLine(row.seat)}` : row.seat === "a" ? "Player A" : "Player B";
  const yours = state === "Your move" || state === "Your turn to plant";
  const body = (
    <>
      {world ? <Baton seed={row.id} size={16} state={!row.accepted ? "partner" : (duel || orchard) && !yours ? "idle" : "yours"} /> : <span />}
      <b>Run {row.id.padStart(3, "0")}</b>
      <span>{name}</span>
      <span className="run-row-stage">{summary}</span>
      <span>{seat}</span>
    </>
  );
  const link = <a className="run-row" href={`/w/${row.world}/run/${row.id}`}>{body}</a>;
  if (!world) return link;
  return <WorldScope world={{ ...world, name }} className="run-row-scope">{link}</WorldScope>;
}

/** Whose move it is in a Duel, or how it ended, from the hall's board. Empty until read. */
function useDuelState(config: AppConfig | undefined, lobby: string, row: ListedRun): string {
  const [state, setState] = useState("");
  useEffect(() => {
    const hall = lobby ? duelPaths(lobby)?.hall : undefined;
    if (!config || !hall) return;
    const controller = new AbortController();
    void readDuelBoard(config, hall, row.id, controller.signal)
      .then((board) => { if (!controller.signal.aborted) setState(stateLine(board, row.seat)); })
      .catch(() => { if (!controller.signal.aborted) setState("The board could not be read"); });
    return () => controller.abort();
  }, [config, lobby, row.id, row.seat]);
  return state;
}

/** Whose turn it is on an Orchard hillside, or the harvest. Empty until read. */
function useOrchardState(config: AppConfig | undefined, lobby: string, row: ListedRun): string {
  const [state, setState] = useState("");
  useEffect(() => {
    const hillside = lobby ? orchardPaths(lobby)?.hillside : undefined;
    if (!config || !hillside) return;
    const controller = new AbortController();
    void readOrchardRow(config, hillside, row.id, controller.signal)
      .then((read) => { if (!controller.signal.aborted) setState(orchardRowLine(read.hillside, read.room, row.seat)); })
      .catch(() => { if (!controller.signal.aborted) setState("The hillside could not be read"); });
    return () => controller.abort();
  }, [config, lobby, row.id, row.seat]);
  return state;
}

function label(id: string): string {
  return id.charAt(0).toUpperCase() + id.slice(1);
}
