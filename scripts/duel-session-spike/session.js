// A session key held by the page, and a signer for Duel moves made with it.
// Spike code: it proves the path from a browser to the chain. It is not the player app.
//
// The chain side (pinned gno v1.8.0-rc.1):
//   - MsgCreateSession (/auth.m_create_session) is signed once by the main wallet.
//   - A session-signed tx carries the main wallet as the msg caller and the signer,
//     and its signature carries session_addr. The ante handler loads the session
//     account at <main>/session/<session_addr> and checks the allow paths, the
//     expiry (by block time) and the spend cap.
//   - The signature is over the sorted amino JSON of the sign doc. This file uses the
//     legacy fee rendering {"gas_fee","gas_wanted"}, which the chain still verifies.
//   - The tx is amino binary, which is proto3 with google.protobuf.Any for interfaces.
//
// The key is secp256k1. The Ed25519 version worked on chain but could not be registered
// through @gnolang/gno-js-client 3.1.0, which Adena uses: that library writes only
// secp256k1 keys correctly into the text the main wallet signs. WebCrypto has no
// secp256k1, so the key is raw bytes and signing uses the bundled noble library.

import { secp256k1, sha256, ripemd160 } from "./vendor/noble.js";

export const KEY_TYPE = "/tm.PubKeySecp256k1";

// ---------- bytes ----------
const enc = new TextEncoder();
export const b64 = bytes => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};
export const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const concat = parts => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

// ---------- bech32 (addresses) ----------
const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
function polymod(values) {
  const G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >> i) & 1) chk ^= G[i];
  }
  return chk;
}
const hrpExpand = hrp => [...[...hrp].map(c => c.charCodeAt(0) >> 5), 0, ...[...hrp].map(c => c.charCodeAt(0) & 31)];
function toWords(bytes) {
  let acc = 0, bits = 0;
  const out = [];
  for (const b of bytes) {
    acc = (acc << 8) | b; bits += 8;
    while (bits >= 5) { bits -= 5; out.push((acc >> bits) & 31); }
  }
  if (bits > 0) out.push((acc << (5 - bits)) & 31);
  return out;
}
export function bech32(hrp, bytes) {
  const data = toWords(bytes);
  const mod = polymod([...hrpExpand(hrp), ...data, 0, 0, 0, 0, 0, 0]) ^ 1;
  const chk = [];
  for (let i = 0; i < 6; i++) chk.push((mod >> (5 * (5 - i))) & 31);
  return hrp + "1" + [...data, ...chk].map(d => CHARSET[d]).join("");
}

// ---------- the session key ----------
// `secret` is the 32-byte private key. Whoever can read it can sign as this session.
export function newSessionKey() { return sessionFromSecret(secp256k1.utils.randomSecretKey()); }
export function sessionFromSecret(secret) {
  const pub = secp256k1.getPublicKey(secret, true); // compressed, 33 bytes
  return { secret, pub, address: secp256k1Address(pub) };
}
// tm2: a secp256k1 address is RIPEMD-160 of SHA-256 of the compressed public key.
export const secp256k1Address = pub => bech32("g", ripemd160(sha256(pub)));
// The key as MsgCreateSession and the signature carry it in amino JSON.
export const pubKeyJSON = pub => ({ "@type": KEY_TYPE, value: b64(pub) });
// tm2 signs SHA-256 of the payload: a 64-byte r||s with low S. noble hashes the message itself.
export const signBytes = (session, payload) => secp256k1.sign(payload, session.secret);

// ---------- proto3 writer ----------
function varint(n) {
  let v = BigInt(n);
  const out = [];
  while (v >= 0x80n) { out.push(Number(v & 0x7fn) | 0x80); v >>= 7n; }
  out.push(Number(v));
  return Uint8Array.from(out);
}
const zigzag = n => { const v = BigInt(n); return v >= 0n ? v << 1n : (-v << 1n) - 1n; };
const tag = (field, wire) => varint((field << 3) | wire);
const fBytes = (field, bytes) => bytes.length ? concat([tag(field, 2), varint(bytes.length), bytes]) : new Uint8Array();
const fString = (field, s) => fBytes(field, enc.encode(s));
const fMsg = (field, bytes) => concat([tag(field, 2), varint(bytes.length), bytes]);
const fSint64 = (field, n) => BigInt(n) === 0n ? new Uint8Array() : concat([tag(field, 0), varint(zigzag(n))]);
const any = (typeUrl, value) => concat([fString(1, typeUrl), fBytes(2, value)]);

// vm.m_call
function msgCallBinary(m) {
  return concat([
    fString(1, m.caller), fString(2, m.send || ""), fString(3, m.max_deposit || ""),
    fString(4, m.pkg_path), fString(5, m.func), ...(m.args || []).map(a => fMsg(6, enc.encode(a))),
  ]);
}

// The key in gnokey's bech32 form (gpub1…), for `gnokey maketx session create -pubkey`.
export const pubKeyBech32 = pub => bech32("gpub", any(KEY_TYPE, fBytes(1, pub)));

// ---------- the sign payload ----------
// Go's json.Marshal of a sorted map: keys sorted, no spaces, and <, >, & escaped.
function goJSON(v) {
  if (Array.isArray(v)) return "[" + v.map(goJSON).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().map(k => goJSON(k) + ":" + goJSON(v[k])).join(",") + "}";
  if (typeof v === "string") return JSON.stringify(v).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  return JSON.stringify(v);
}
const callJSON = m => {
  const o = { "@type": "/vm.m_call", caller: m.caller, send: m.send || "", max_deposit: m.max_deposit || "", pkg_path: m.pkg_path, func: m.func };
  if (m.args && m.args.length) o.args = m.args;
  return o;
};
export function signPayload({ chainId, accountNumber, sequence, gasWanted, gasFee, msg, memo = "" }) {
  return enc.encode(goJSON({
    account_number: String(accountNumber), chain_id: chainId, sequence: String(sequence),
    fee: { gas_fee: gasFee, gas_wanted: String(gasWanted) },
    msgs: [callJSON(msg)], memo,
  }));
}

// ---------- the tx ----------
export function txBinary({ msg, gasWanted, gasFee, pub, signature, sessionAddr, memo = "" }) {
  const fee = concat([fSint64(1, gasWanted), fString(2, gasFee)]);
  const sig = concat([
    fMsg(1, any(KEY_TYPE, fBytes(1, pub))),
    fBytes(2, signature),
    fString(3, sessionAddr),
  ]);
  return concat([fMsg(1, any("/vm.m_call", msgCallBinary(msg))), fMsg(2, fee), fMsg(3, sig), fString(4, memo)]);
}

// ---------- the node ----------
export async function rpc(url, method, params) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(`${method}: ${j.error.message} ${j.error.data || ""}`);
  return j.result;
}
async function abci(url, path, data = "") {
  const res = await rpc(url, "abci_query", { path, data: b64(enc.encode(data)) });
  const base = res.response.ResponseBase;
  if (base.Error) throw new Error(base.Log || "query failed");
  return base.Data ? new TextDecoder().decode(unb64(base.Data)) : "";
}
export async function sessionAccount(url, main, sessionAddr) {
  let raw;
  try { raw = await abci(url, `auth/accounts/${main}/session/${sessionAddr}`); }
  catch (e) { if (/SessionNotFound|session not found/.test(e.message)) return null; throw e; }
  if (!raw || raw === "null") return null;
  const j = JSON.parse(raw);
  const base = j.BaseSessionAccount;
  return {
    accountNumber: base.BaseAccount.account_number, sequence: base.BaseAccount.sequence,
    expiresAt: Number(base.expires_at), spendLimit: base.spend_limit, spendUsed: base.spend_used || "", allowPaths: j.allow_paths || [],
  };
}
export const qeval = async (url, expr) => abci(url, "vm/qeval_json", expr);

// Sign one call with the session key and broadcast it. Returns the height, gas and the chain's log.
// `account` skips the lookup (a test uses it to send a signature the chain has no session for).
export async function sendWithSession({ url, chainId, main, session, pkgPath, func, args, gasWanted = 80_000_000, gasFee = "1000000ugnot", account }) {
  const acc = account || await sessionAccount(url, main, session.address);
  if (!acc) throw new Error("This session key is not registered for this wallet.");
  const msg = { caller: main, pkg_path: pkgPath, func, args };
  const payload = signPayload({ chainId, accountNumber: acc.accountNumber, sequence: acc.sequence, gasWanted, gasFee, msg });
  const signature = signBytes(session, payload);
  const tx = txBinary({ msg, gasWanted, gasFee, pub: session.pub, signature, sessionAddr: session.address });
  const res = await rpc(url, "broadcast_tx_commit", { tx: b64(tx) });
  const check = res.check_tx.ResponseBase, deliver = res.deliver_tx.ResponseBase;
  const failed = check.Error || deliver.Error;
  return {
    ok: !failed, height: res.height, gasUsed: res.deliver_tx.GasUsed || res.check_tx.GasUsed,
    log: failed ? (deliver.Log || check.Log || "") : "", hash: res.hash,
  };
}

// The one-time message the main wallet signs to register the key.
// spend_period must not be 0: gno-js-client signs "spend_period":"0", the chain leaves a zero out,
// and the signature no longer matches. One day is used here.
// Adena v1.22.5's page check (validateTransactionMessageOfCreateSession) wants session_key as a
// protobuf Any: { type_url, value } where value is the encoded PubKeySecp256k1 message, not the raw key.
// keyFormat "bytes" passes that value as a Uint8Array (as Adena's own Add Session screen does);
// "base64" passes it as a base64 string. The operator's Adena v1.22.5 test (2026-11-29) passed with "bytes".
export function createSessionMsg({ main, session, allowPaths, expiresAt, spendLimit, keyFormat = "bytes" }) {
  const encoded = fBytes(1, session.pub);
  return {
    type: "/auth.m_create_session",
    value: {
      creator: main,
      session_key: { type_url: KEY_TYPE, value: keyFormat === "base64" ? b64(encoded) : encoded },
      expires_at: String(expiresAt), allow_paths: allowPaths, spend_limit: spendLimit, spend_period: "86400",
    },
  };
}
