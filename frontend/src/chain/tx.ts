import { canonicalRunId, rpcCall } from "../gno";

export type TxOutcome =
  | { state: "pending" }
  | { state: "confirmed"; height: string; events?: unknown[] }
  | { state: "failed"; message: string };

type TxResponseBase = { Error?: unknown; Log?: string; Events?: unknown[] };

type TxResponse = {
  result?: {
    height?: unknown;
    tx_result?: TxResponseBase & { ResponseBase?: TxResponseBase };
  };
  error?: { message?: string };
};

/** CometBFT `tx`. A missing hash is still pending. A deliver error is the realm's sentence. */
export function decodeTx(rpc: TxResponse): TxOutcome {
  if (rpc.error) return { state: "pending" };
  const result = rpc.result;
  if (!result?.tx_result) return { state: "pending" };
  const response = result.tx_result.ResponseBase ?? result.tx_result;
  if (response.Error) return { state: "failed", message: realmSentence(response.Log || "The transaction failed.") };
  const height = result.height;
  const heightText = typeof height === "number" && Number.isSafeInteger(height) && height >= 0
    ? String(height)
    : typeof height === "string" && /^\d+$/.test(height)
      ? height
      : "";
  if (!heightText) return { state: "pending" };
  return { state: "confirmed", height: heightText, ...(Array.isArray(response.Events) ? { events: response.Events } : {}) };
}

/**
 * The panic text from a deliver log, without the runtime prefix. The node puts the stack
 * trace after the panic line, so only that line is kept.
 */
export function realmSentence(log: string): string {
  const marker = "panic: ";
  const at = log.lastIndexOf(marker);
  const rest = at >= 0 ? log.slice(at + marker.length) : log;
  const sentence = (rest.trim().split("\n", 1)[0] ?? "").trim();
  return sentence || "The transaction failed.";
}

export async function readTx(rpcUrl: string, hash: string, signal?: AbortSignal): Promise<TxOutcome> {
  if (!hash || hash.length > 200) return { state: "failed", message: "The wallet did not return a transaction hash." };
  try {
    const rpc = await rpcCall(rpcUrl, "relay-worlds-tx", "tx", { hash: rpcHash(hash) }, signal) as TxResponse;
    return decodeTx(rpc);
  } catch {
    return { state: "pending" };
  }
}

// The node accepts a byte slice as base64. Wallets and explorers may display hex.
export function rpcHash(hash: string): string {
  if (!/^(?:0x)?[0-9a-f]{64}$/i.test(hash)) return hash;
  const hex = hash.replace(/^0x/i, "");
  const bytes = hex.match(/../g) ?? [];
  return btoa(bytes.map((byte) => String.fromCharCode(Number.parseInt(byte, 16))).join(""));
}

export function eventValue(events: unknown[] | undefined, type: string, target: string, expected: Record<string, string>) {
  const matches: Record<string, string>[] = [];
  for (const event of events ?? []) {
    if (!record(event) || event.type !== type || event.pkg_path !== target || !Array.isArray(event.attrs)) continue;
    const attributes = new Map<string, string>();
    for (const item of event.attrs) {
      if (record(item) && typeof item.key === "string" && typeof item.value === "string" && !attributes.has(item.key)) {
        attributes.set(item.key, item.value);
      }
    }
    if (attributes.size === event.attrs.length && Object.entries(expected).every(([key, value]) => attributes.get(key) === value)) {
      matches.push(Object.fromEntries(attributes));
    }
  }
  return matches.length === 1 ? matches[0] : undefined;
}

export function createdRunId(events: unknown[] | undefined, lobby: string, playerA: string, playerB: string): string {
  const id = eventValue(events, "RunCreated", lobby, { playerA, playerB })?.runID ?? "";
  return canonicalRunId(id) ? id : "";
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
