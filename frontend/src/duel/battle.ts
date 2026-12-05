// Whether captures play as fights. A player's choice, kept in this browser. It changes only what
// this screen shows and plays: the chain and the other player's screen are untouched.

import { useSyncExternalStore } from "react";

const KEY = "relay-worlds:duel-battle";
const listeners = new Set<() => void>();

export function battleOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setBattle(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // Storage refused: the switch still works for this page.
    fallback = on;
  }
  for (const listener of listeners) listener();
}

let fallback: boolean | null = null;

function snapshot(): boolean {
  return fallback ?? battleOn();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useBattle(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, snapshot, () => true);
  return [on, setBattle];
}
