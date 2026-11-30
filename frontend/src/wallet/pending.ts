const prefix = "relay-worlds:tx:";
const legacyKey = "relay-worlds:pending";

export type PendingTx = {
  chainId: string;
  deployment: string;
  hash: string;
  kind: "create" | "accept" | "move";
  action: string;
  worldId: string;
  target: string;
  address: string;
  invited?: string;
  /** A coded open seat's code, kept so the confirmed run can show its invite link. */
  seatCode?: string;
  runId: string;
  since: number;
};

export function pendingKey(entry: PendingTx): string {
  return prefix + JSON.stringify([entry.chainId, entry.deployment, entry.address, entry.hash]);
}

export function savePending(entry: PendingTx): void {
  localStorage.setItem(pendingKey(entry), JSON.stringify(entry));
}

export function loadPending(): PendingTx[] {
  // Earlier clients kept argument-bearing fallback URLs in this entry.
  localStorage.removeItem(legacyKey);
  const entries: PendingTx[] = [];
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (!key?.startsWith(prefix)) continue;
    try {
      const entry = JSON.parse(localStorage.getItem(key) ?? "null") as PendingTx | null;
      if (entry && pendingKey(entry) === key && Number.isFinite(entry.since)) entries.push(entry);
    } catch {
      // Other entries remain independently recoverable.
    }
  }
  return entries.sort((a, b) => a.since - b.since);
}

export function clearPending(entry: PendingTx): void {
  localStorage.removeItem(pendingKey(entry));
}
