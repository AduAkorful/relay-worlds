// What one session key may do in a world: the realms it may call, the gas each move asks for,
// and the words the Ready card uses. Each world names its own realms. No world's key reaches another's.

import type { DuelPaths, OrchardPaths, RoomPaths } from "../chain/rooms";
import { LIGHT_MOVE_GAS, MOVE_GAS } from "./chain";

export type SessionScope = {
  /** Package paths the key may call, each sent to the chain as `vm/exec:<path>`. */
  paths: string[];
  /** Gas each move asks for. The fee, and so the cap, follow from it. */
  gas: number;
  /** "Ready the hall". */
  title: string;
  /** "The hall is ready". */
  readyTitle: string;
  /** "Readying the hall…". */
  busyTitle: string;
  /** The confirm sheet's Allows line. */
  allows: string;
  /** Finishes "It lets this page sign …". */
  reach: string;
  /** Finishes "Anyone who copies this browser's storage could …". */
  risk: string;
};

/** The Duel: the hall only. The door and guest rooms keep their popup. Its moves measured 33.7–47.5M gas. */
export function duelScope(paths: DuelPaths): SessionScope {
  return {
    paths: [paths.hall], gas: MOVE_GAS,
    title: "Ready the hall", readyTitle: "The hall is ready", busyTitle: "Readying the hall…",
    allows: "Your moves in this world's hall, nothing else",
    reach: "your moves in this hall",
    risk: "play your Duel games",
  };
}

/** Lantern: both rooms and the door. The Lobby (invitations, keys) and guest rooms keep their popup. */
export function lanternScope(rooms: RoomPaths): SessionScope {
  return {
    paths: [rooms.signal, rooms.switches, rooms.vault], gas: LIGHT_MOVE_GAS,
    title: "Ready the rooms", readyTitle: "The rooms are ready", busyTitle: "Readying the rooms…",
    allows: "Your codes, switches, hints and banks in this world's rooms and vault, nothing else",
    reach: "your codes, switches, hints and banks in this world's rooms",
    risk: "play your moves in this world",
  };
}

/** Orchard: the hillside and the door. The Lobby and guest rooms keep their popup. */
export function orchardScope(paths: OrchardPaths): SessionScope {
  return {
    paths: [paths.hillside, paths.vault], gas: LIGHT_MOVE_GAS,
    title: "Ready the hillside", readyTitle: "The hillside is ready", busyTitle: "Readying the hillside…",
    allows: "Your plantings and the harvest book in this world, nothing else",
    reach: "your plantings in this world",
    risk: "plant on your turns in this world",
  };
}

/** One key per chain, wallet and set of realms. A one-realm scope keeps the Duel's earlier store name. */
export function scopeId(scope: SessionScope): string {
  return scope.paths.join(",");
}
