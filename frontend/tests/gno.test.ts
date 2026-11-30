import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppConfig } from "../src/config";
import { canonicalRunId, decodeStatus, gnoQuote, NotPublishedError, queryError, queryString, queryStringAt, realmLink, realmPathLink, transactionLink } from "../src/gno";

const config: AppConfig = {
  rpcUrl: "http://127.0.0.1:26657",
  chainId: "dev",
  gnowebUrl: "http://127.0.0.1:8888/ignored/path",
  directoryPath: "gno.land/r/g1pub/relay_worlds/directory/v1",
};

const switchPath = "gno.land/r/g1pub/relay_worlds/lantern/switch_room/v1";
const signalPath = "gno.land/r/g1pub/relay_worlds/lantern/signal/v1";
const bonusPath = "gno.land/r/g1bonus/relay_worlds/lantern/bonus/v1";
const runHubPath = "gno.land/r/g1pub/relay_worlds/lantern/hub/v1";

// The shape of a vm/qeval_json result for a Gno string.
function str(value: string) {
  return { T: { "@type": "/gno.PrimitiveType", value: "16" }, V: { "@type": "/gno.StringValue", value } };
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

describe("queryString", () => {
  it("reads one string result through vm/qeval_json", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(rpcBody({ results: [str("{}")] }))));
    vi.stubGlobal("fetch", fetchMock);

    expect(await queryString(config, `${runHubPath}.Progress(42)`)).toBe("{}");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(config.rpcUrl);
    const body = JSON.parse(init.body as string);
    expect(body.method).toBe("abci_query");
    expect(body.params.path).toBe("vm/qeval_json");
    expect(atob(body.params.data)).toBe(`${runHubPath}.Progress(42)`);
  });

  it("picks one string among several results, and refuses a missing one", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(rpcBody({ results: [str("1"), str("orchard")] })))));
    expect(await queryStringAt(config, "x.Stage(1)", 1)).toBe("orchard");
    await expect(queryStringAt(config, "x.Stage(1)", 2)).rejects.toThrow("unexpected result");
    await expect(queryString(config, "x.Stage(1)")).rejects.toThrow("unexpected string result");
  });

  it("surfaces HTTP, RPC, and query errors", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 502 })));
    await expect(queryString(config, "x.Y()")).rejects.toThrow("HTTP 502");

    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { message: "node down" } }))));
    await expect(queryString(config, "x.Y()")).rejects.toThrow("node down");

    const rejected = { result: { response: { ResponseBase: { Data: null, Error: { msg: "x" }, Log: "package not found" } } } };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(rejected))));
    await expect(queryString(config, "x.Y()")).rejects.toThrow(NotPublishedError);

    const empty = { result: { response: { ResponseBase: { Data: null, Error: null } } } };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(empty))));
    await expect(queryString(config, "x.Y()")).rejects.toThrow("no query data");
  });
});

describe("query errors", () => {
  const banner = "--= Error =--\nData: vm.InvalidPkgPathError{abciError:vm.abciError{}}\nMsg Traces:\n    0  /gnoroot/gno.land/pkg/sdk/vm/errors.go:89 - package not found: gno.land/r/x/directory/v1\nStack Trace:\n    0  /gnoroot/tm2/pkg/errors/errors.go:93";
  it("names a missing realm plainly, with no stack trace", () => {
    const error = queryError(banner);
    expect(error).toBeInstanceOf(NotPublishedError);
    expect(error.message).not.toMatch(/gnoroot|Stack|--=/);
  });
  it("keeps a realm's own panic sentence and a trace's message", () => {
    expect(queryError("--= Error =--\npanic: Run 9 does not exist.\ngoroutine 1").message).toBe("Run 9 does not exist.");
    expect(queryError("--= Error =--\nMsg Traces:\n    0  /a/b.go:1 - bad expression\nStack Trace:\n 0 /x").message).toBe("bad expression");
    expect(queryError("").message).toBe("Gno rejected the query.");
  });
});

describe("links", () => {
  it("prefills the exact pinned realm action on the gnoweb origin", () => {
    expect(transactionLink(config, switchPath, "SetSwitches", { runID: "7", order: "2 4 1 3" })).toBe(
      "http://127.0.0.1:8888/r/g1pub/relay_worlds/lantern/switch_room/v1$help&func=SetSwitches&runID=7&order=2+4+1+3",
    );
  });

  it("encodes answers so they cannot inject extra parameters", () => {
    const link = transactionLink(config, signalPath, "Solve", { runID: "7", answer: "a&runID=9" });
    expect(new URLSearchParams(link.split("$help&")[1]).getAll("runID")).toEqual(["7"]);
  });

  it("opens a realm page for the same run", () => {
    expect(realmLink(config, bonusPath, "7")).toBe("http://127.0.0.1:8888/r/g1bonus/relay_worlds/lantern/bonus/v1:7");
  });

  it("keeps the slashes in a floor replay path", () => {
    expect(realmPathLink(config, runHubPath, "12/floor/1")).toBe("http://127.0.0.1:8888/r/g1pub/relay_worlds/lantern/hub/v1:12/floor/1");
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
