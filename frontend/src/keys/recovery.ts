import { queryString } from "../gno";
import type { AppConfig } from "../config";
import type { Progress } from "../chain/progress";
import { floorAnchor, hexOf } from "./anchor";
import { pairSecret } from "./floorKey";
import { loadRunSecret } from "./secret";

export type RecoverySlot = { version: string; recipient: string; sender: string; sealed: string };
export type Recovery = { a: RecoverySlot; b: RecoverySlot };

export async function readRecovery(config: AppConfig, lobby: string, runId: string, signal: AbortSignal): Promise<Recovery> {
  const value = JSON.parse(await queryString(config, `${lobby}.Recovery(${runId})`, signal)) as Recovery;
  for (const slot of [value.a, value.b]) {
    if (!slot || !/^(0|[1-9][0-9]{0,18})$/.test(slot.version) ||
        ![slot.recipient, slot.sender].every((key) => key === "" || /^[0-9a-f]{64}$/.test(key)) ||
        !/^(?:[0-9a-f]{2}){0,128}$/.test(slot.sealed)) {
      throw new Error("The Lobby returned an unreadable recovery request.");
    }
  }
  return value;
}

export function secretId(config: AppConfig, lobby: string, progress: Progress): string {
  return JSON.stringify([config.chainId, lobby, progress.runId, progress.keys.anchor]);
}

export function recoveryContext(id: string, seat: string, slot: RecoverySlot): string {
  return JSON.stringify([id, seat, slot.version, slot.recipient]);
}

export async function matchesAnchor(secret: Uint8Array, progress: Progress): Promise<boolean> {
  return hexOf(await floorAnchor(secret, BigInt(progress.runId), progress.floors.length)) === progress.keys.anchor;
}

export async function secretFor(id: string, progress: Progress, seat: "a" | "b"): Promise<Uint8Array | null> {
  const cached = await loadRunSecret(id);
  if (cached && await matchesAnchor(cached, progress)) return cached;
  const mine = seat === "a" ? progress.keys.pubA : progress.keys.pubB;
  const partner = seat === "a" ? progress.keys.pubB : progress.keys.pubA;
  if (!mine || !partner) return null;
  try {
    const secret = await pairSecret(mine, partner);
    return await matchesAnchor(secret, progress) ? secret : null;
  } catch {
    return null;
  }
}
