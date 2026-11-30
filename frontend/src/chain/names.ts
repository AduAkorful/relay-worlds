// Player names from the platform's names realm: one random, unique name per wallet, such as
// "Amber Heron 4271". The realm gives a name when a wallet first plays. This file only reads.

import type { AppConfig } from "../config";
import { isAccountAddress, queryString } from "../gno";

const NAME = /^[A-Z][a-z]{2,11} [A-Z][a-z]{2,11} [1-9][0-9]{3}$/;
/** NamesOf answers at most this many addresses in one read. */
export const NAMES_BATCH = 100;

/** The names realm sits beside the directory: …/relay_worlds/directory/v1 → …/relay_worlds/names/v1. */
export function namesPath(config: AppConfig): string {
  const suffix = "/directory/v1";
  return config.directoryPath.endsWith(suffix) ? config.directoryPath.slice(0, -suffix.length) + "/names/v1" : "";
}

/** `NamesOf`'s JSON object, keeping only well-formed addresses and names. */
export function parseNames(json: string): Map<string, string> {
  const value = JSON.parse(json) as unknown;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("The names realm answered in a form this app cannot read.");
  const out = new Map<string, string>();
  for (const [address, name] of Object.entries(value as Record<string, unknown>)) {
    if (isAccountAddress(address) && typeof name === "string" && NAME.test(name)) out.set(address, name);
  }
  return out;
}

/** Names for up to 100 addresses in one read. An address without a name is left out. */
export async function readNames(config: AppConfig, addresses: string[], signal?: AbortSignal): Promise<Map<string, string>> {
  const path = namesPath(config);
  const wanted = addresses.filter(isAccountAddress).slice(0, NAMES_BATCH);
  if (!path || wanted.length === 0) return new Map();
  return parseNames(await queryString(config, `${path}.NamesOf("${wanted.join(",")}")`, signal));
}
