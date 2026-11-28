import { isPackagePath } from "../config";

export type RoomPaths = { signal: string; switches: string; vault: string };

/** A world's rooms sit beside the Lobby the directory names. */
export function roomPaths(lobby: string): RoomPaths | null {
  if (!lobby.endsWith("/lobby/v1")) return null;
  const stem = lobby.slice(0, -"/lobby/v1".length);
  const paths = {
    signal: `${stem}/signal/v1`,
    switches: `${stem}/switch_room/v1`,
    vault: `${stem}/vault/v1`,
  };
  if (!isPackagePath(paths.signal) || !isPackagePath(paths.switches) || !isPackagePath(paths.vault)) return null;
  return paths;
}

/** Odd floors give the code to A and the switches to B. Even floors swap them. */
export function actingSeat(floor: number, room: "code" | "sequence"): "a" | "b" {
  const odd = floor % 2 === 1;
  if (room === "code") return odd ? "a" : "b";
  return odd ? "b" : "a";
}
