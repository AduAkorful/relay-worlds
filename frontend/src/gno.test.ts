import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppConfig } from "./config";
import { canonicalRunId, decodeProgress, decodeStatus, getRunProgress, gnoQuote, realmLink, realmPathLink, transactionLink } from "./gno";

const config: AppConfig = {
  rpcUrl: "http://127.0.0.1:26657",
  chainId: "dev",
  gnowebUrl: "http://127.0.0.1:8888/ignored/path",
  directoryPath: "gno.land/r/g1pub/relay_worlds/directory/v1",
};

const switchPath = "gno.land/r/g1pub/relay_worlds/switch_room/v1";
const signalPath = "gno.land/r/g1pub/relay_worlds/signal_room/v2";
const bonusPath = "gno.land/r/g1bonus/relay_worlds/bonus_room/v1";
const runHubPath = "gno.land/r/g1pub/relay_worlds/run_hub/v1";

// Shapes of vm/qeval_json results for Gno primitive bool and string values.
function bool(value: boolean) {
  const bytes = new Uint8Array(8);
  bytes[0] = value ? 1 : 0;
  return {
    T: { "@type": "/gno.PrimitiveType", value: "4" },
    ...(value ? { N: btoa(String.fromCharCode(...bytes)) } : {}),
  };
}

function str(value: string) {
  return { T: { "@type": "/gno.PrimitiveType", value: "16" }, V: { "@type": "/gno.StringValue", value } };
}

function results(overrides: Partial<Record<number, unknown>> = {}) {
  const base = [
    bool(true), str("g1playera"), str("g1playerb"), bool(true), bool(true), bool(false), bool(false), bool(false),
    str("switches"), bool(true), str("violet amber"), str("amber=L violet=G"), str("2 1"),
  ];
  return base.map((value, index) => (index in overrides ? overrides[index] : value));
}

function rpcBody(payload: unknown) {
  const data = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(payload))));
  return { jsonrpc: "2.0", id: "relay-worlds-progress", result: { response: { ResponseBase: { Data: data, Error: null, Log: "" } } } };
}

afterEach(() => vi.unstubAllGlobals());

describe("canonicalRunId", () => {
  it("accepts positive canonical int64 decimals", () => {
    expect(canonicalRunId("1")).toBe(true);
    expect(canonicalRunId("9223372036854775807")).toBe(true);
  });

  it.each(["", "0", "01", "-1", "+1", "1.0", "1e3", " 1", "abc", "9223372036854775808"])("rejects %j", (value) => {
    expect(canonicalRunId(value)).toBe(false);
  });
});

describe("decodeProgress", () => {
  it("maps the Run Hub results by position", () => {
    expect(decodeProgress(results())).toEqual({
      exists: true,
      playerA: "g1playera",
      playerB: "g1playerb",
      accepted: true,
      signalComplete: true,
      switchesComplete: false,
      vaultWon: false,
      bonusEntered: false,
      stage: "switches",
      puzzleAvailable: true,
      sequence: "violet amber",
      legend: "amber=L violet=G",
      switchOrder: "2 1",
    });
  });

  it("rejects a result with the wrong arity", () => {
    expect(() => decodeProgress(results().slice(0, 12))).toThrow("unexpected progress result");
    expect(() => decodeProgress({})).toThrow("unexpected progress result");
  });

  it("rejects unknown stages and mistyped values instead of guessing", () => {
    expect(() => decodeProgress(results({ 8: str("lobby") }))).toThrow("unknown stage");
    expect(() => decodeProgress(results({ 0: str("true") }))).toThrow("unexpected boolean");
    expect(() => decodeProgress(results({ 1: bool(true) }))).toThrow("unexpected string");
    expect(() => decodeProgress(results({ 3: { ...bool(true), N: btoa("\u0001") } }))).toThrow("invalid boolean");
  });
});

describe("getRunProgress", () => {
  it("queries Run Hub GetProgress through vm/qeval_json", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(rpcBody({ results: results() }))));
    vi.stubGlobal("fetch", fetchMock);

    const progress = await getRunProgress(config, runHubPath, "42");

    expect(progress.stage).toBe("switches");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(config.rpcUrl);
    const body = JSON.parse(init.body as string);
    expect(body.method).toBe("abci_query");
    expect(body.params.path).toBe("vm/qeval_json");
    expect(atob(body.params.data)).toBe(`${runHubPath}.GetProgress(42)`);
  });

  it("never sends a non-canonical run ID to the node", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(getRunProgress(config, runHubPath, "1)+x(")).rejects.toThrow("positive whole numbers");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("surfaces HTTP, RPC, and query errors", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 502 })));
    await expect(getRunProgress(config, runHubPath, "1")).rejects.toThrow("HTTP 502");

    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { message: "node down" } }))));
    await expect(getRunProgress(config, runHubPath, "1")).rejects.toThrow("node down");

    const rejected = { result: { response: { ResponseBase: { Data: null, Error: { msg: "x" }, Log: "package not found" } } } };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(rejected))));
    await expect(getRunProgress(config, runHubPath, "1")).rejects.toThrow("package not found");

    const empty = { result: { response: { ResponseBase: { Data: null, Error: null } } } };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(empty))));
    await expect(getRunProgress(config, runHubPath, "1")).rejects.toThrow("no query data");
  });
});

describe("links", () => {
  it("prefills the exact pinned realm action on the gnoweb origin", () => {
    expect(transactionLink(config, switchPath, "SetSwitches", { runID: "7", order: "2 4 1 3" })).toBe(
      "http://127.0.0.1:8888/r/g1pub/relay_worlds/switch_room/v1$help&func=SetSwitches&runID=7&order=2+4+1+3",
    );
  });

  it("encodes answers so they cannot inject extra parameters", () => {
    const link = transactionLink(config, signalPath, "Solve", { runID: "7", answer: "a&runID=9" });
    expect(new URLSearchParams(link.split("$help&")[1]).getAll("runID")).toEqual(["7"]);
  });

  it("opens a realm page for the same run", () => {
    expect(realmLink(config, bonusPath, "7")).toBe("http://127.0.0.1:8888/r/g1bonus/relay_worlds/bonus_room/v1:7");
  });

  it("keeps the slashes in a floor replay path", () => {
    expect(realmPathLink(config, runHubPath, "12/floor/1")).toBe("http://127.0.0.1:8888/r/g1pub/relay_worlds/run_hub/v1:12/floor/1");
    expect(() => realmPathLink(config, runHubPath, "../floor")).toThrow("cannot be opened");
  });
});

describe("decodeStatus", () => {
  it("reads the height as a number or a decimal string, and the chain id", () => {
    expect(decodeStatus({ result: { sync_info: { latest_block_height: "26", latest_block_time: "2026-11-27T00:00:00Z" }, node_info: { network: "dev" } } })).toEqual({
      height: "26", time: "2026-11-27T00:00:00Z", network: "dev",
    });
    expect(decodeStatus({ result: { sync_info: { latest_block_height: 3, latest_block_time: "2026-11-27T00:00:00Z" }, node_info: { network: "dev" } } }).height).toBe("3");
  });

  it("refuses a status with no height or chain id", () => {
    expect(() => decodeStatus({ result: { sync_info: { latest_block_time: "2026-11-27T00:00:00Z" }, node_info: { network: "dev" } } })).toThrow("block height");
    expect(() => decodeStatus({ result: { sync_info: { latest_block_height: "1", latest_block_time: "2026-11-27T00:00:00Z" }, node_info: {} } })).toThrow("chain ID");
  });
});

describe("gnoQuote", () => {
  it("quotes a plain value and refuses one that could change the call", () => {
    expect(gnoQuote("lantern")).toBe('"lantern"');
    expect(() => gnoQuote('a"b')).toThrow("cannot be placed");
    expect(() => gnoQuote("a\\b")).toThrow("cannot be placed");
  });
});
