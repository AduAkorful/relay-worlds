import type { AppConfig } from "../config";
import { isPackagePath } from "../config";
import { canonicalRunId, canonicalWorldId, isAccountAddress, queryString } from "../gno";
import { isRecord } from "./json";

/** A run as the Lobby's `Run` and `OpenSeats` write it, with the open-seat flags. */
export type SeatRow = {
  id: string;
  world: string;
  tier: string;
  split: boolean;
  accepted: boolean;
  created: number;
  seatOpen: boolean;
  coded: boolean;
  withdrawn: boolean;
  /** Player A's wallet, which posted the seat. */
  playerA: string;
};

export function parseSeatRow(value: unknown): SeatRow {
  if (!isRecord(value)) throw new Error("The Lobby returned a run this app cannot read.");
  const id = typeof value.id === "number" && Number.isSafeInteger(value.id) ? String(value.id) : "";
  const world = typeof value.world === "string" ? value.world : "";
  const tier = typeof value.tier === "string" ? value.tier : "";
  const created = typeof value.created === "number" && Number.isSafeInteger(value.created) ? value.created : -1;
  if (!canonicalRunId(id)) throw new Error("The Lobby returned a run id this app cannot open.");
  if (!canonicalWorldId(world)) throw new Error("The Lobby named a world this app cannot open.");
  if (!/^[a-z0-9-]+$/.test(tier)) throw new Error("The Lobby named a tier this app cannot open.");
  if (created < 0) throw new Error("The Lobby returned a height this app cannot read.");
  const flags = ["split", "accepted", "seatOpen", "coded", "withdrawn"] as const;
  for (const flag of flags) {
    if (typeof value[flag] !== "boolean") throw new Error("The Lobby returned a flag this app cannot read.");
  }
  return {
    id, world, tier, created,
    split: value.split as boolean,
    accepted: value.accepted as boolean,
    seatOpen: value.seatOpen as boolean,
    coded: value.coded as boolean,
    withdrawn: value.withdrawn as boolean,
    playerA: typeof value.playerA === "string" && isAccountAddress(value.playerA) ? value.playerA : "",
  };
}

export function parseSeatRows(json: string): SeatRow[] {
  let value: unknown;
  try {
    value = JSON.parse(json) as unknown;
  } catch {
    throw new Error("The open seats are not valid JSON.");
  }
  if (!Array.isArray(value)) throw new Error("The open seats are not a list.");
  return value.map(parseSeatRow);
}

/** One run's open-seat state. */
export async function readSeat(config: AppConfig, lobby: string, runId: string, signal?: AbortSignal): Promise<SeatRow> {
  if (!isPackagePath(lobby) || !canonicalRunId(runId)) throw new Error("That run cannot be read.");
  const json = await queryString(config, `${lobby}.Run(${runId})`, signal);
  try {
    return parseSeatRow(JSON.parse(json) as unknown);
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error("The run is not valid JSON.");
    throw error;
  }
}

/** Public open seats nobody has taken, newest first. */
export async function readOpenSeats(config: AppConfig, lobby: string, signal?: AbortSignal, offset = 0): Promise<SeatRow[]> {
  if (!isPackagePath(lobby)) throw new Error("That Lobby cannot be read.");
  if (!Number.isSafeInteger(offset) || offset < 0) throw new Error("That page cannot be read.");
  return parseSeatRows(await queryString(config, `${lobby}.OpenSeats(${offset}, 50)`, signal));
}

/** A fresh seat code: 32 random bytes as hex. Only the invite link carries it. */
export function makeSeatCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The hex SHA-256 the Lobby stores for a seat code. */
export async function seatHash(code: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code)));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The seat code in a link's fragment (`#seat=…`), or "". The fragment never reaches a server. */
export function seatCodeFromHash(hash: string): string {
  const code = new URLSearchParams(hash.replace(/^#/, "")).get("seat") ?? "";
  return /^[0-9a-f]{64}$/.test(code) ? code : "";
}

const codePrefix = "relay-worlds:seat:";

function codeKey(config: AppConfig, lobby: string, runId: string): string {
  return codePrefix + JSON.stringify([config.chainId, lobby, runId]);
}

/** Player A keeps the code in this browser so the invite link can be shown again. */
export function rememberSeatCode(config: AppConfig, lobby: string, runId: string, code: string): void {
  try { localStorage.setItem(codeKey(config, lobby, runId), code); } catch { /* the link was shown once */ }
}

export function storedSeatCode(config: AppConfig, lobby: string, runId: string): string {
  try {
    const code = localStorage.getItem(codeKey(config, lobby, runId)) ?? "";
    return /^[0-9a-f]{64}$/.test(code) ? code : "";
  } catch {
    return "";
  }
}

/** The link Player A sends. A coded seat carries its code in the fragment. */
export function seatLink(origin: string, worldId: string, runId: string, code: string): string {
  return `${origin}/w/${worldId}/run/${runId}${code ? `#seat=${code}` : ""}`;
}
