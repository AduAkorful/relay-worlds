import type { AppConfig } from "./config";
import { isPackagePath } from "./config";

export type RunStage = "unknown" | "invitation" | "signal" | "switches" | "vault" | "bonus" | "complete";

export type RunProgress = {
  exists: boolean;
  playerA: string;
  playerB: string;
  accepted: boolean;
  signalComplete: boolean;
  switchesComplete: boolean;
  vaultWon: boolean;
  bonusEntered: boolean;
  stage: RunStage;
  puzzleAvailable: boolean;
  sequence: string;
  legend: string;
  switchOrder: string;
};

const maxInt64 = 9223372036854775807n;

/** Run IDs are positive canonical decimal int64 values, as the realms require. */
export function canonicalRunId(value: string): boolean {
  return /^[1-9][0-9]*$/.test(value) && BigInt(value) <= maxInt64;
}

/** A world id safe to place inside a realm expression. */
export function canonicalWorldId(value: string): boolean {
  return /^[a-z0-9-]+$/.test(value);
}

/** A bech32 account address safe to place, unquoted, in a realm expression. */
export function isAccountAddress(value: string): boolean {
  return /^g1[02-9ac-hj-np-z]{38}$/.test(value);
}

type AminoValue = {
  T?: { value?: string; "@type"?: string };
  V?: { value?: unknown; "@type"?: string };
  N?: string;
};

type RpcResponse = {
  result?: {
    response?: {
      ResponseBase?: { Data?: string | null; Error?: unknown; Log?: string };
    };
    sync_info?: { latest_block_height?: unknown; latest_block_time?: unknown };
    node_info?: { network?: unknown };
  };
  error?: { message?: string };
};

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function decodeBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

function decodeAminoBoolean(value: AminoValue): boolean {
  if (value.T?.["@type"] !== "/gno.PrimitiveType" || value.T.value !== "4") {
    throw new Error("Run Hub returned an unexpected boolean value.");
  }
  if (!value.N) return false;
  const bytes = decodeBase64(value.N);
  if (bytes.length !== 8) throw new Error("Run Hub returned an invalid boolean encoding.");
  return bytes[0] !== 0;
}

function decodeAminoString(value: AminoValue): string {
  if (value.T?.value !== "16" || value.V?.["@type"] !== "/gno.StringValue" || typeof value.V.value !== "string") {
    throw new Error("Run Hub returned an unexpected string value.");
  }
  return value.V.value;
}

export function decodeProgress(values: unknown): RunProgress {
  if (!Array.isArray(values) || values.length !== 13) throw new Error("Run Hub returned an unexpected progress result.");
  const typed = values as AminoValue[];
  const stage = decodeAminoString(typed[8]) as RunStage;
  const validStages: RunStage[] = ["unknown", "invitation", "signal", "switches", "vault", "bonus", "complete"];
  if (!validStages.includes(stage)) throw new Error("Run Hub returned an unknown stage.");
  return {
    exists: decodeAminoBoolean(typed[0]),
    playerA: decodeAminoString(typed[1]),
    playerB: decodeAminoString(typed[2]),
    accepted: decodeAminoBoolean(typed[3]),
    signalComplete: decodeAminoBoolean(typed[4]),
    switchesComplete: decodeAminoBoolean(typed[5]),
    vaultWon: decodeAminoBoolean(typed[6]),
    bonusEntered: decodeAminoBoolean(typed[7]),
    stage,
    puzzleAvailable: decodeAminoBoolean(typed[9]),
    sequence: decodeAminoString(typed[10]),
    legend: decodeAminoString(typed[11]),
    switchOrder: decodeAminoString(typed[12]),
  };
}

export async function rpcCall(rpcUrl: string, id: string, method: string, params: unknown, signal?: AbortSignal): Promise<RpcResponse> {
  const response = await fetch(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal,
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
  if (!response.ok) throw new Error(`RPC request failed with HTTP ${response.status}.`);
  const rpc = (await response.json()) as RpcResponse;
  if (rpc.error) throw new Error(rpc.error.message || "RPC query failed.");
  return rpc;
}

/** One vm/qeval_json read. `data` is the base64 expression, matching the Gno JSON query. */
export async function queryEval(config: AppConfig, expression: string, signal?: AbortSignal): Promise<unknown> {
  const data = bytesToBase64(new TextEncoder().encode(expression));
  const rpc = await rpcCall(config.rpcUrl, "relay-worlds-query", "abci_query", { path: "vm/qeval_json", data, prove: false }, signal);
  const query = rpc.result?.response?.ResponseBase;
  if (!query) throw new Error("RPC response did not include an application query result.");
  if (query.Error) throw new Error(query.Log || "Gno rejected the query.");
  if (!query.Data) throw new Error("Gno returned no query data.");
  const decoded = JSON.parse(new TextDecoder().decode(decodeBase64(query.Data))) as { results?: unknown };
  return decoded.results;
}

/** One string among several results, such as the room name in `Stage(runID)`. */
export async function queryStringAt(config: AppConfig, expression: string, index: number, signal?: AbortSignal): Promise<string> {
  const results = await queryEval(config, expression, signal);
  if (!Array.isArray(results) || results.length <= index) throw new Error("Gno returned an unexpected result.");
  return decodeAminoString(results[index] as AminoValue);
}

/** A realm function that returns one string. */
export async function queryString(config: AppConfig, expression: string, signal?: AbortSignal): Promise<string> {
  const results = await queryEval(config, expression, signal);
  if (!Array.isArray(results) || results.length !== 1) throw new Error("Gno returned an unexpected string result.");
  return decodeAminoString(results[0] as AminoValue);
}

export type ChainStatus = {
  height: string;
  time: string;
  network: string;
};

/**
 * CometBFT `status` on the pinned v1.8.0-rc.1 node.
 * `result.sync_info.latest_block_height` is an Amino int64 (a number or a decimal string).
 * `result.sync_info.latest_block_time` is an RFC3339 timestamp.
 * `result.node_info.network` is the chain ID.
 */
export function decodeStatus(rpc: { result?: RpcResponse["result"] }): ChainStatus {
  const result = rpc.result;
  const height = result?.sync_info?.latest_block_height;
  const time = result?.sync_info?.latest_block_time;
  const network = result?.node_info?.network;
  const heightText = typeof height === "number" && Number.isSafeInteger(height) && height >= 0
    ? String(height)
    : typeof height === "string" && /^\d+$/.test(height)
      ? height
      : "";
  if (!heightText || typeof time !== "string" || !time) throw new Error("RPC status did not include a block height.");
  if (typeof network !== "string" || !network.trim()) throw new Error("RPC status did not include a chain ID.");
  return { height: heightText, time, network: network.trim() };
}

export async function getStatus(rpcUrl: string, signal?: AbortSignal): Promise<ChainStatus> {
  const rpc = await rpcCall(rpcUrl, "relay-worlds-status", "status", {}, signal);
  return decodeStatus(rpc);
}

export async function getRunProgress(config: AppConfig, packagePath: string, runId: string, signal?: AbortSignal): Promise<RunProgress> {
  if (!isPackagePath(packagePath)) throw new Error("Run Hub path is not a package path.");
  if (!canonicalRunId(runId)) throw new Error("Run IDs are positive whole numbers.");
  const results = await queryEval(config, `${packagePath}.GetProgress(${runId})`, signal);
  return decodeProgress(results);
}

export function transactionLink(config: AppConfig, packagePath: string, functionName: string, args: Record<string, string>): string {
  const url = new URL(config.gnowebUrl);
  const realm = packagePath.replace(/^gno\.land\/r\//, "");
  const parameters = new URLSearchParams({ func: functionName, ...args });
  return `${url.origin}/r/${realm}$help&${parameters.toString()}`;
}

export function realmLink(config: AppConfig, packagePath: string, runId: string): string {
  const url = new URL(config.gnowebUrl);
  const realm = packagePath.replace(/^gno\.land\/r\//, "");
  return `${url.origin}/r/${realm}:${encodeURIComponent(runId)}`;
}

/** A gnoweb page whose path has several segments, such as a hub floor replay. */
export function realmPathLink(config: AppConfig, packagePath: string, suffix: string): string {
  if (!isPackagePath(packagePath)) throw new Error("That package path cannot be opened.");
  if (!suffix || suffix.length > 80 || !/^[A-Za-z0-9/]+$/.test(suffix) || suffix.includes("//") || suffix.startsWith("/") || suffix.endsWith("/")) {
    throw new Error("That realm path cannot be opened.");
  }
  const url = new URL(config.gnowebUrl);
  const realm = packagePath.replace(/^gno\.land\/r\//, "");
  const safe = suffix.split("/").map((part) => encodeURIComponent(part)).join("/");
  return `${url.origin}/r/${realm}:${safe}`;
}

export function packageLink(config: AppConfig, packagePath: string): string {
  const url = new URL(config.gnowebUrl);
  const realm = packagePath.replace(/^gno\.land\/r\//, "");
  return `${url.origin}/r/${realm}`;
}

/** Quote a value for a Gno expression. Refuses characters that could change the call. */
export function gnoQuote(value: string): string {
  if (value.length > 200 || !/^[\x20-\x7e]+$/.test(value) || /["\\]/.test(value)) {
    throw new Error("That value cannot be placed in a realm read.");
  }
  return `"${value}"`;
}
