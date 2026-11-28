import type { AppConfig } from "../config";
import { isPackagePath } from "../config";
import { canonicalWorldId, gnoQuote, queryString } from "../gno";

export type DirectoryWorld = {
  id: string;
  name: string;
  status: string;
  lobby: string;
  record: string;
  hub: string;
};

export type GuestRoom = {
  world: string;
  path: string;
  title: string;
};

export function parseWorlds(json: string): DirectoryWorld[] {
  const value = JSON.parse(json) as unknown;
  if (!Array.isArray(value)) throw new Error("The directory did not return a world list.");
  return value.map((entry) => {
    if (!isRecord(entry) || entry.kind !== "world") throw new Error("The directory returned an unexpected world.");
    const world = {
      id: text(entry.id),
      name: text(entry.name),
      status: text(entry.status),
      lobby: text(entry.lobby),
      record: text(entry.record),
      hub: text(entry.hub),
    };
    if (!canonicalWorldId(world.id) || !isPackagePath(world.lobby) || !isPackagePath(world.record) || !isPackagePath(world.hub)) {
      throw new Error("The directory returned a world the app cannot open.");
    }
    return world;
  });
}

export function parseGuestRooms(json: string, worldId: string): GuestRoom[] {
  const value = JSON.parse(json) as unknown;
  if (!Array.isArray(value)) throw new Error("The directory did not return a guest-room list.");
  return value.map((entry) => {
    if (!isRecord(entry) || entry.kind !== "guest") throw new Error("The directory returned an unexpected guest room.");
    const room = { world: text(entry.world), path: text(entry.path), title: text(entry.title) };
    if (room.world !== worldId || !isPackagePath(room.path) || !room.title) {
      throw new Error("The directory returned a guest room the app cannot open.");
    }
    return room;
  });
}

export async function readWorlds(config: AppConfig, signal?: AbortSignal): Promise<DirectoryWorld[]> {
  const json = await queryString(config, `${config.directoryPath}.Worlds()`, signal);
  return parseWorlds(json);
}

export async function readGuestRooms(config: AppConfig, worldId: string, signal?: AbortSignal, offset = 0): Promise<GuestRoom[]> {
  if (!canonicalWorldId(worldId) || !Number.isSafeInteger(offset) || offset < 0) throw new Error("That world id cannot be read.");
  const json = await queryString(config, `${config.directoryPath}.GuestRoomsPage(${gnoQuote(worldId)}, ${offset}, 50)`, signal);
  return parseGuestRooms(json, worldId);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}
