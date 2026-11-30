import { describe, expect, it } from "vitest";
import { addressOf, b64, bech32, bech32Valid, createSessionMessage, encodedKey, goJSON, pubKeyBech32, revokeSessionMessage, signBytes, signPayload, txBinary, unb64, verifyBytes } from "../../src/session/codec";
import { capFor, feeFor, judgeSession, MOVE_GAS, parseGasPrice, parseSessionAccount, readBroadcast, type SessionAccount } from "../../src/session/chain";
import { sessionFromSecret, storeName } from "../../src/session/key";

// Golden values from the session-key spike (since removed), whose moves landed on gnodev and
// through the operator's Adena. The secret is 1, 2, … 32.
const secret = Uint8Array.from({ length: 32 }, (_, i) => i + 1);
const golden = {
  pub: "AoS/dWImK71pQAhXSPO+avpSrjFxVRgezjG2Y1HM/6Sw",
  address: "g1tp7fhly84qm6q4hhzmp0nh5frtdugmys0klk3d",
  gpub: "gpub1pgfj7ard9eg82cjtv4u4xetrwqer2dntxyfzxz3pq2zt7atzyc4m662qppt53ua7dta99t33w923s8kwxxmxx5wvl7jtqa4kj4h",
  payload: '{"account_number":"57","chain_id":"dev","fee":{"gas_fee":"160000ugnot","gas_wanted":"80000000"},"memo":"","msgs":[{"@type":"/vm.m_call","args":["4","e2","e4",""],"caller":"g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5","func":"Move","max_deposit":"","pkg_path":"gno.land/r/test/duel/hall/v1","send":""}],"sequence":"3"}',
  sig: "bWJXBCbHbbXYcefaRjEyT1t9fJtTiVl/Z/HjQ+JItmMwbUWeEW+v/Qr3GQaSh5FU/ef6fO7DuYhzYquTYj6mHQ==",
  tx: "CmkKCi92bS5tX2NhbGwSWwooZzFqZzhtdHV0dTlraGhmd2M0bnhtdWhjcGZ0ZjBwYWpkaGZ2c3FmNSIcZ25vLmxhbmQvci90ZXN0L2R1ZWwvaGFsbC92MSoETW92ZTIBNDICZTIyAmU0MgASEgiA0KVMEgsxNjAwMDB1Z25vdBqoAQo6ChMvdG0uUHViS2V5U2VjcDI1NmsxEiMKIQKEv3ViJiu9aUAIV0jzvmr6Uq4xcVUYHs4xtmNRzP+ksBJAbWJXBCbHbbXYcefaRjEyT1t9fJtTiVl/Z/HjQ+JItmMwbUWeEW+v/Qr3GQaSh5FU/ef6fO7DuYhzYquTYj6mHRooZzF0cDdmaGx5ODRxbTZxNGhoem1wMG5oNWZydGR1Z215czBrbGszZA==",
};
const main = "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5";
const hall = "gno.land/r/test/duel/hall/v1";
const call = { caller: main, pkgPath: hall, func: "Move", args: ["4", "e2", "e4", ""] };

describe("the session codec", () => {
  it("matches the BIP-173 vectors", () => {
    expect(bech32("a", new Uint8Array())).toBe("a12uel5l");
    expect(bech32Valid("abcdef1qpzry9x8gf2tvdw0s3jn54khce6mua7lmqqqxw")).toBe(true);
    expect(bech32Valid("a12uel5m")).toBe(false);
  });

  it("derives the key, address and gpub the spike registered", () => {
    const key = sessionFromSecret(secret);
    expect(b64(key.pub)).toBe(golden.pub);
    expect(key.address).toBe(golden.address);
    expect(addressOf(key.pub)).toBe(golden.address);
    expect(pubKeyBech32(key.pub)).toBe(golden.gpub);
  });

  it("signs the same bytes into the same transaction", () => {
    const key = sessionFromSecret(secret);
    const payload = signPayload({ chainId: "dev", accountNumber: "57", sequence: "3", gasWanted: 80_000_000, gasFee: "160000ugnot", call });
    expect(new TextDecoder().decode(payload)).toBe(golden.payload);
    const signature = signBytes(key.secret, payload);
    expect(b64(signature)).toBe(golden.sig);
    expect(verifyBytes(key.pub, payload, signature)).toBe(true);
    expect(b64(txBinary({ call, gasWanted: 80_000_000, gasFee: "160000ugnot", pub: key.pub, signature, sessionAddr: key.address }))).toBe(golden.tx);
  });

  it("escapes like Go's json.Marshal", () => {
    expect(goJSON({ b: "<&>", a: [1, "x"] })).toBe('{"a":[1,"x"],"b":"\\u003c\\u0026\\u003e"}');
  });

  it("gives Adena the session key as an Any with the encoded key as bytes", () => {
    const key = sessionFromSecret(secret);
    const message = createSessionMessage({ main, pub: key.pub, paths: [hall], expiresAt: 1_700_021_600, spendLimit: "19200000ugnot" });
    expect(message.type).toBe("/auth.m_create_session");
    expect(message.value.creator).toBe(main);
    expect(message.value.session_key.type_url).toBe("/tm.PubKeySecp256k1");
    expect(message.value.session_key.value).toBeInstanceOf(Uint8Array);
    expect([...message.value.session_key.value]).toEqual([0x0a, 33, ...unb64(golden.pub)]);
    expect(message.value.allow_paths).toEqual([`vm/exec:${hall}`]);
    const several = createSessionMessage({ main, pub: key.pub, paths: [hall, "gno.land/r/test/duel/vault/v1"], expiresAt: 1, spendLimit: "1ugnot" });
    expect(several.value.allow_paths).toEqual([`vm/exec:${hall}`, "vm/exec:gno.land/r/test/duel/vault/v1"]);
    // A zero spend_period breaks the signature: the client signs "0" and the chain omits it.
    expect(message.value.spend_period).toBe("86400");
    expect(message.value.expires_at).toBe("1700021600");
    expect([...revokeSessionMessage(main, key.pub).value.session_key.value]).toEqual([...encodedKey(key.pub)]);
  });

  it("keeps one key per chain, wallet and hall", () => {
    expect(storeName("onyx-1", main, hall)).toBe(`onyx-1|${main}|${hall}`);
  });
});

describe("fees and the session account", () => {
  const onyx = parseGasPrice('{"gas":"1000","price":"1ugnot"}');

  it("pays twice the block gas price, rounded up", () => {
    expect(feeFor(MOVE_GAS, onyx)).toBe(160_000n);
    expect(feeFor(1, onyx)).toBe(2n);
    expect(capFor(onyx)).toBe("19200000ugnot");
    expect(() => parseGasPrice('{"gas":"0","price":"1ugnot"}')).toThrow();
    expect(() => parseGasPrice('{"gas":"1000","price":"1atom"}')).toThrow();
  });

  const raw = JSON.stringify({
    BaseSessionAccount: { BaseAccount: { address: golden.address, account_number: "57", sequence: "3" }, master_address: main, expires_at: "1700021600", spend_limit: "19200000ugnot", spend_used: "4350000ugnot" },
    allow_paths: [`vm/exec:${hall}`],
  });

  it("reads the session account", () => {
    const account = parseSessionAccount(raw)!;
    expect(account).toEqual({ accountNumber: "57", sequence: "3", expiresAt: 1_700_021_600, spendLimit: 19_200_000n, spendUsed: 4_350_000n, allowPaths: [`vm/exec:${hall}`] });
    expect(parseSessionAccount("null")).toBeNull();
  });

  it("judges whether the key can sign one more move", () => {
    const account = parseSessionAccount(raw) as SessionAccount;
    expect(judgeSession(account, hall, 1_700_000_000, 160_000n).state).toBe("ready");
    expect(judgeSession(null, hall, 1_700_000_000, 160_000n).state).toBe("missing");
    expect(judgeSession(account, hall, 1_700_021_600, 160_000n).state).toBe("expired");
    expect(judgeSession(account, "gno.land/r/test/other/v1", 1_700_000_000, 160_000n).state).toBe("elsewhere");
    expect(judgeSession({ ...account, spendUsed: 19_100_000n }, hall, 1_700_000_000, 160_000n).state).toBe("spent");
    const rooms = ["gno.land/r/test/lantern/signal/v1", "gno.land/r/test/lantern/switch_room/v1", "gno.land/r/test/lantern/vault/v1"];
    const three = { ...account, allowPaths: rooms.map((path) => `vm/exec:${path}`) };
    expect(judgeSession(three, rooms, 1_700_000_000, 160_000n).state).toBe("ready");
    expect(judgeSession({ ...three, allowPaths: three.allowPaths.slice(0, 2) }, rooms, 1_700_000_000, 160_000n).state).toBe("elsewhere");
  });

  it("reads a broadcast in the chain's words", () => {
    expect(readBroadcast({ height: "17", hash: "abc", check_tx: { ResponseBase: {} }, deliver_tx: { ResponseBase: {} } })).toEqual({ ok: true, height: "17", hash: "abc" });
    expect(readBroadcast({ deliver_tx: { ResponseBase: { Error: {}, Log: "msg:0,success:false,log:--= Error =--\npanic: That move is not legal." } } })).toEqual({ ok: false, message: "That move is not legal.", retry: "" });
    expect(readBroadcast({ check_tx: { ResponseBase: { Error: {}, Log: "unauthorized error: signature verification failed; verify correct account, sequence, and chain-id" } } }).ok === false).toBe(true);
    const seq = readBroadcast({ check_tx: { ResponseBase: { Error: {}, Log: "signature verification failed" } } });
    expect(!seq.ok && seq.retry).toBe("sequence");
    const fee = readBroadcast({ check_tx: { ResponseBase: { Error: {}, Log: "insufficient fees; got: {Gas-Wanted: 80000000, Gas-Fee 1ugnot}" } } });
    expect(!fee.ok && fee.retry).toBe("fee");
    const allowed = readBroadcast({ check_tx: { ResponseBase: { Error: {}, Log: "SessionNotAllowedError" } } });
    expect(!allowed.ok && allowed.message).toBe("The session key is not allowed to do that.");
  });
});
