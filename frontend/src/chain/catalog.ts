import { useEffect, useSyncExternalStore } from "react";
import type { AppConfig } from "../config";
import { readGuestRooms, readWorlds } from "./directory";
import type { DirectoryWorld, GuestRoom } from "./directory";

export type Catalog = {
  worlds: DirectoryWorld[] | null;
  guests: Record<string, GuestRoom[] | undefined>;
  pending: boolean;
  error: string;
};

let key = "";
let timer = 0;
let listeners = new Set<() => void>();
let watched = new Set<string>();
let catalog: Catalog = { worlds: null, guests: {}, pending: false, error: "" };

function emit() {
  listeners.forEach((listener) => listener());
}

function currentConfig(): AppConfig | null {
  const [rpcUrl, chainId, gnowebUrl, directoryPath] = key.split("\n");
  if (!rpcUrl || !chainId || !gnowebUrl || !directoryPath) return null;
  return { rpcUrl, chainId, gnowebUrl, directoryPath };
}

async function refreshWorlds() {
  const config = currentConfig();
  const stamp = key;
  if (!config) return;
  try {
    const worlds = await readWorlds(config);
    if (key !== stamp) return;
    catalog = { ...catalog, worlds, pending: false, error: "" };
    emit();
    await Promise.all([...watched].map((worldId) => refreshGuests(worldId)));
  } catch (cause) {
    if (key !== stamp) return;
    catalog = {
      ...catalog,
      pending: false,
      error: cause instanceof Error ? cause.message : "The directory could not be read.",
    };
    emit();
  }
}

async function refreshGuests(worldId: string) {
  const config = currentConfig();
  const stamp = key;
  if (!config) return;
  try {
    const rooms = await readGuestRooms(config, worldId, AbortSignal.timeout(8_000));
    if (key !== stamp) return;
    catalog = { ...catalog, guests: { ...catalog.guests, [worldId]: rooms } };
    emit();
  } catch {
    // The directory shelf can retry independently of world and run reads.
  }
}

function schedule() {
  window.clearTimeout(timer);
  const delay = catalog.worlds ? 20_000 : 6_000;
  timer = window.setTimeout(() => { void refreshWorlds().finally(schedule); }, delay);
}

export function startCatalog(config: AppConfig) {
  const next = [config.rpcUrl, config.chainId, config.gnowebUrl, config.directoryPath].join("\n");
  if (next === key) return;
  key = next;
  catalog = { worlds: null, guests: {}, pending: true, error: "" };
  emit();
  void refreshWorlds().finally(schedule);
}

export function watchGuests(worldId: string) {
  if (watched.has(worldId)) return;
  watched.add(worldId);
  if (key) void refreshGuests(worldId);
}

export function subscribeCatalog(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function catalogSnapshot(): Catalog {
  return catalog;
}

export function useCatalog(config: AppConfig): Catalog {
  useEffect(() => { startCatalog(config); }, [config]);
  return useSyncExternalStore(subscribeCatalog, catalogSnapshot, catalogSnapshot);
}

export function useGuestRooms(config: AppConfig, worldId: string): GuestRoom[] | undefined {
  useEffect(() => { if (worldId) watchGuests(worldId); }, [worldId]);
  const snapshot = useCatalog(config);
  return snapshot.guests[worldId];
}
