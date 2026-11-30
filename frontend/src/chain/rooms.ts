import { isPackagePath } from "../config";

export type RoomPaths = { signal: string; switches: string; vault: string };

export type DuelPaths = { hall: string; vault: string };

export type OrchardPaths = { hillside: string; vault: string };

function stemOf(lobby: string): string | null {
  return lobby.endsWith("/lobby/v1") ? lobby.slice(0, -"/lobby/v1".length) : null;
}

/** A Lantern world's rooms sit beside the Lobby the directory names. */
export function roomPaths(lobby: string): RoomPaths | null {
  const stem = stemOf(lobby);
  if (!stem) return null;
  const paths = {
    signal: `${stem}/signal/v1`,
    switches: `${stem}/switch_room/v1`,
    vault: `${stem}/vault/v1`,
  };
  if (!isPackagePath(paths.signal) || !isPackagePath(paths.switches) || !isPackagePath(paths.vault)) return null;
  return paths;
}

/** A Duel world's hall and door sit beside its Lobby. */
export function duelPaths(lobby: string): DuelPaths | null {
  const stem = stemOf(lobby);
  if (!stem) return null;
  const paths = { hall: `${stem}/hall/v1`, vault: `${stem}/vault/v1` };
  if (!isPackagePath(paths.hall) || !isPackagePath(paths.vault)) return null;
  return paths;
}

/** An Orchard world's hillside and door sit beside its Lobby. */
export function orchardPaths(lobby: string): OrchardPaths | null {
  const stem = stemOf(lobby);
  if (!stem) return null;
  const paths = { hillside: `${stem}/hillside/v1`, vault: `${stem}/vault/v1` };
  if (!isPackagePath(paths.hillside) || !isPackagePath(paths.vault)) return null;
  return paths;
}

/** Odd floors give the code to A and the switches to B. Even floors swap them. */
export function actingSeat(floor: number, room: "code" | "sequence"): "a" | "b" {
  const odd = floor % 2 === 1;
  if (room === "code") return odd ? "a" : "b";
  return odd ? "b" : "a";
}
