import { describe, expect, it } from "vitest";
import { parseTiers } from "../../src/chain/tiers";
import { createdRunId, decodeTx, realmSentence, rpcHash } from "../../src/chain/tx";
import { parseBoard } from "../../src/chain/board";
import { parseRuns } from "../../src/chain/runs";
import { isAccountAddress } from "../../src/gno";
import { floorAnchor, hexOf } from "../../src/keys/anchor";
import { callMessage, classify, readAccount } from "../../src/wallet/adena";
import { clearPending, loadPending, savePending } from "../../src/wallet/pending";

const caller = `g1${"q".repeat(38)}`;
const lobby = `gno.land/r/${caller}/relay_worlds/lobby/v1`;
const secret = "secret-scalar-must-stay-out";

describe("Adena responses", () => {
  it("treats an existing connection and a redundant switch as success", () => {
    expect(classify({ code: 4001, status: "failure", type: "ALREADY_CONNECTED" }).kind).toBe("ok");
    expect(classify({ code: 4001, status: "failure", type: "REDUNDANT_CHANGE_REQUEST" }).kind).toBe("ok");
  });

  it("reads a hash from either success type", () => {
    expect(classify({ code: 0, status: "success", type: "TRANSACTION_SENT", data: { hash: "abc" } })).toEqual({ kind: "sent", hash: "abc" });
    expect(classify({ code: 0, status: "success", type: "TRANSACTION_BROADCAST_SUCCESS", data: { hash: "def" } })).toEqual({ kind: "sent", hash: "def" });
  });

  // What Adena answers a DoContract that landed: the node's broadcast result, hash included.
  it("reads Adena's own success answer as sent, not as a refusal", () => {
    const response = { code: 0, status: "success", type: "TRANSACTION_SUCCESS", message: "Transaction has been successfully executed.", data: { hash: "ghi", height: "12" } };
    expect(classify(response)).toEqual({ kind: "sent", hash: "ghi" });
  });

  it("maps lock, rejection, and a missing account", () => {
    expect(classify({ code: 2000, status: "failure", type: "WALLET_LOCKED" }).kind).toBe("locked");
    expect(classify({ code: 4000, status: "failure", type: "TRANSACTION_REJECTED" }).kind).toBe("rejected");
    expect(classify({ code: 3002, status: "failure", type: "NO_ACCOUNT" }).kind).toBe("noAccount");
  });

  it("keeps the realm sentence from a failed transaction", () => {
    const message = "Invite a valid wallet different from your own.";
    expect(classify({ code: 4001, status: "failure", type: "TRANSACTION_FAILED", message }).kind).toBe("failed");
    expect(realmSentence(`call panic: ${message}`)).toBe(message);
    for (const sentence of [
      "This tier keeps the clue split.",
      "Stakes are not open yet.",
      "Use a 32-byte key.",
      "Only the invited wallet can accept this run.",
    ]) {
      expect(realmSentence(`panic: ${sentence}`)).toBe(sentence);
    }
    // The pinned node's deliver log: the VM panic, then a stack trace after the panic line.
    const log = "--= Error =--\nData: errors.FmtError{}\nMsg Traces:\n    0  errors.go:103 - VM panic: The game is over.\nStacktrace:\npanic: The game is over.\nResign at gno.land/r/x/duel/hall/v1/hall.gno:159\n\n\nStack Trace:\n    0  errors.go:88\n";
    expect(realmSentence(log)).toBe("The game is over.");    // A wallet failure that carries the same log is cut to the sentence; a plain one is kept.
    expect(classify({ status: "failure", type: "TRANSACTION_FAILED", message: log })).toEqual({ kind: "failed", message: "The game is over." });
    expect(classify({ status: "failure", type: "TRANSACTION_FAILED", message: "Insufficient funds." })).toEqual({ kind: "failed", message: "Insufficient funds." });
  });

  it("reads the account address and chain id", () => {
    expect(readAccount({ data: { address: caller, chainId: "dev" } })).toEqual({ address: caller, chainId: "dev" });
    expect(readAccount({ data: { address: "not-an-address", chainId: "dev" } })).toBeNull();
  });
});

describe("a signed call", () => {
  it("sends string arguments and leaves the private scalar out", () => {
    const message = callMessage(caller, lobby, "CreateRun", [caller, "gentle", "true", "0", "ab".repeat(32)]);
    const body = JSON.stringify(message);
    expect(body).not.toContain(secret);
    expect(message.messages[0].value.args).toEqual([caller, "gentle", "true", "0", "ab".repeat(32)]);
    expect(message.messages[0].value.send).toBe("");
    expect(isAccountAddress("g1short")).toBe(false);
  });

  it("stores a hash to resume and not a key", () => {
    const memory = new Map<string, string>();
    const store = {
      get length() { return memory.size; },
      key: (index: number) => [...memory.keys()][index] ?? null,
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => { memory.set(key, value); },
      removeItem: (key: string) => { memory.delete(key); },
    };
    Object.defineProperty(globalThis, "localStorage", { value: store, configurable: true });
    const create = { hash: "abc", kind: "create" as const, worldId: "lantern", target: lobby, address: caller,
      chainId: "dev", deployment: lobby, since: 10, runId: "", action: "CreateRun" };
    const second = { ...create, hash: "def", since: 11 };
    savePending(create);
    savePending(second);
    expect(JSON.stringify(loadPending())).not.toContain(secret);
    expect(loadPending().map((item) => item.hash)).toEqual(["abc", "def"]);
    clearPending(create);
    expect(loadPending()).toEqual([second]);
  });
});

describe("tiers, runs, and the anchor", () => {
  it("reads the tier rows from the lobby JSON", () => {
    const rows = parseTiers('[{"id":"gentle","floors":3,"splitDefault":true,"splitLocked":false},{"id":"standard","floors":5,"splitDefault":true,"splitLocked":true}]');
    expect(rows.map((row) => row.id)).toEqual(["gentle", "standard"]);
    expect(rows[1].splitLocked).toBe(true);
  });

  it("reads a wallet's runs and a tier board", () => {
    const runs = parseRuns('[{"id":16,"world":"lantern","tier":"standard","split":false,"seat":"b","accepted":true,"created":20}]');
    expect(runs[0]).toMatchObject({ id: "16", world: "lantern", seat: "b", created: 20 });
    const board = parseBoard('[{"rank":1,"lobby":"gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/relay_worlds/lantern/lobby/v1","runID":13,"tier":"gentle","seats":{"a":"left","b":"right"},"banked":2,"score":25,"elapsed":14}]');
    expect(board[0]).toMatchObject({ rank: 1, runId: "13", banked: 2, score: 25 });
    expect(parseBoard("[]")).toEqual([]);
  });

  it("derives k_0 by hashing once per floor", async () => {
    const anchor = await floorAnchor(new Uint8Array(32).fill(1), 12n, 3);
    expect(hexOf(anchor)).toBe("71eb9a5d196891095452b6ce721e896f644a2fd18f9df30ea3d69095b2d0f2c9");
  });

  it("treats a missing transaction as pending and a deliver error as the sentence", () => {
    expect(decodeTx({ error: { message: "tx not found" } }).state).toBe("pending");
    expect(decodeTx({ result: { height: "8", tx_result: { Log: "" } } })).toEqual({ state: "confirmed", height: "8" });
    expect(decodeTx({ result: { height: 9, tx_result: { Error: {}, Log: "panic: Stakes are not open yet." } } })).toEqual({
      state: "failed",
      message: "Stakes are not open yet.",
    });
  });
});

it("resolves only a unique receipt event from the Lobby for the invited seats", () => {
  const invited = `g1${"p".repeat(38)}`;
  const event = { type: "RunCreated", pkg_path: lobby, attrs: [
    { key: "runID", value: "9007199254740993" },
    { key: "playerA", value: caller }, { key: "playerB", value: invited },
  ] };
  expect(createdRunId([event], lobby, caller, invited)).toBe("9007199254740993");
  expect(createdRunId([event], lobby, invited, caller)).toBe("");
  expect(createdRunId([event, event], lobby, caller, invited)).toBe("");
  expect(createdRunId([event], lobby + "/other", caller, invited)).toBe("");
  expect(createdRunId(undefined, lobby, caller, invited)).toBe("");
});

it("decodes the pinned node's nested deliver response and normalizes a wallet hex hash", () => {
  expect(rpcHash("0x" + "00".repeat(32))).toBe("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=");
  expect(decodeTx({ result: { height: "10", tx_result: { ResponseBase: { Events: [] } } } }))
    .toEqual({ state: "confirmed", height: "10", events: [] });
});
