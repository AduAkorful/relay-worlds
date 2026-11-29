// The bytes a session-signed Duel move is made of. Ported from scripts/duel-session-spike/session.js,
// which landed moves on gnodev and through the operator's Adena (plan 27 §6a).
//
// The chain side (pinned gno v1.8.0-rc.1):
//   - MsgCreateSession (/auth.m_create_session) is signed once by the main wallet, through Adena.
//   - A session-signed tx names the main wallet as the caller and the signer. Its signature
//     carries session_addr, and the chain checks the allow paths, the expiry and the spend cap.
//   - The signature is over the sorted amino JSON of the sign doc, with the legacy fee
//     rendering {"gas_fee","gas_wanted"}, which the chain still verifies.
//   - The tx is amino binary: proto3, with google.protobuf.Any for interfaces.

import { secp256k1 } from "@noble/curves/secp256k1.js";
import { ripemd160 } from "@noble/hashes/legacy.js";
import { sha256 } from "@noble/hashes/sha2.js";

export const KEY_TYPE = "/tm.PubKeySecp256k1";

const enc = new TextEncoder();

export function b64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function unb64(s: string): Uint8Array {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

// ---------- bech32 ----------
const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";

function polymod(values: number[]): number {
  const G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >> i) & 1) chk ^= G[i]!;
  }
  return chk;
}

const hrpExpand = (hrp: string) => [...[...hrp].map((c) => c.charCodeAt(0) >> 5), 0, ...[...hrp].map((c) => c.charCodeAt(0) & 31)];

function toWords(bytes: Uint8Array): number[] {
  let acc = 0;
  let bits = 0;
  const out: number[] = [];
  for (const b of bytes) {
    acc = ((acc << 8) | b) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out.push((acc >> bits) & 31);
    }
  }
  if (bits > 0) out.push((acc << (5 - bits)) & 31);
  return out;
}

export function bech32(hrp: string, bytes: Uint8Array): string {
  const data = toWords(bytes);
  const mod = polymod([...hrpExpand(hrp), ...data, 0, 0, 0, 0, 0, 0]) ^ 1;
  const chk: number[] = [];
  for (let i = 0; i < 6; i++) chk.push((mod >> (5 * (5 - i))) & 31);
  return hrp + "1" + [...data, ...chk].map((d) => CHARSET[d]).join("");
}

/** Checks a bech32 string's checksum, as a test of the encoder against the BIP-173 vectors. */
export function bech32Valid(text: string): boolean {
  const at = text.lastIndexOf("1");
  if (at < 1 || text !== text.toLowerCase()) return false;
  const data = [...text.slice(at + 1)].map((c) => CHARSET.indexOf(c));
  if (data.length < 6 || data.some((d) => d < 0)) return false;
  return polymod([...hrpExpand(text.slice(0, at)), ...data]) === 1;
}

// ---------- the key ----------
/** tm2: a secp256k1 address is RIPEMD-160 of SHA-256 of the compressed public key. */
export function addressOf(pub: Uint8Array): string {
  return bech32("g", ripemd160(sha256(pub)));
}

/** The key as the chain prints it in amino JSON. */
export function pubKeyJSON(pub: Uint8Array): { "@type": string; value: string } {
  return { "@type": KEY_TYPE, value: b64(pub) };
}

/** tm2 verifies SHA-256 of the payload as a 64-byte r||s with low S. noble hashes the message itself. */
export function signBytes(secret: Uint8Array, payload: Uint8Array): Uint8Array {
  return secp256k1.sign(payload, secret);
}

export function verifyBytes(pub: Uint8Array, payload: Uint8Array, signature: Uint8Array): boolean {
  return secp256k1.verify(signature, payload, pub);
}

// ---------- proto3 ----------
function varint(n: number | bigint): Uint8Array {
  let v = BigInt(n);
  const out: number[] = [];
  while (v >= 0x80n) {
    out.push(Number(v & 0x7fn) | 0x80);
    v >>= 7n;
  }
  out.push(Number(v));
  return Uint8Array.from(out);
}

const zigzag = (n: number | bigint) => {
  const v = BigInt(n);
  return v >= 0n ? v << 1n : (-v << 1n) - 1n;
};
const tag = (field: number, wire: number) => varint((field << 3) | wire);
const fBytes = (field: number, bytes: Uint8Array) => (bytes.length ? concat([tag(field, 2), varint(bytes.length), bytes]) : new Uint8Array());
const fString = (field: number, s: string) => fBytes(field, enc.encode(s));
const fMsg = (field: number, bytes: Uint8Array) => concat([tag(field, 2), varint(bytes.length), bytes]);
const fSint64 = (field: number, n: number | bigint) => (BigInt(n) === 0n ? new Uint8Array() : concat([tag(field, 0), varint(zigzag(n))]));
const any = (typeUrl: string, value: Uint8Array) => concat([fString(1, typeUrl), fBytes(2, value)]);

/** The protobuf PubKeySecp256k1 message: field 1, the 33 bytes. */
export const encodedKey = (pub: Uint8Array) => fBytes(1, pub);

/** The key in gnokey's form (gpub1…), for `gnokey maketx session create -pubkey`. */
export const pubKeyBech32 = (pub: Uint8Array) => bech32("gpub", any(KEY_TYPE, encodedKey(pub)));

export type Call = { caller: string; pkgPath: string; func: string; args: string[] };

function callBinary(m: Call): Uint8Array {
  return concat([
    fString(1, m.caller), fString(2, ""), fString(3, ""),
    fString(4, m.pkgPath), fString(5, m.func), ...m.args.map((a) => fMsg(6, enc.encode(a))),
  ]);
}

// ---------- the sign payload ----------
/** Go's json.Marshal of a sorted map: keys sorted, no spaces, and <, >, & escaped. */
export function goJSON(v: unknown): string {
  if (Array.isArray(v)) return "[" + v.map(goJSON).join(",") + "]";
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return "{" + Object.keys(o).sort().map((k) => goJSON(k) + ":" + goJSON(o[k])).join(",") + "}";
  }
  if (typeof v === "string") {
    return JSON.stringify(v).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  }
  return JSON.stringify(v);
}

function callJSON(m: Call): Record<string, unknown> {
  const o: Record<string, unknown> = { "@type": "/vm.m_call", caller: m.caller, send: "", max_deposit: "", pkg_path: m.pkgPath, func: m.func };
  if (m.args.length) o.args = m.args;
  return o;
}

export type SignDoc = { chainId: string; accountNumber: string; sequence: string; gasWanted: number; gasFee: string; call: Call; memo?: string };

export function signPayload(doc: SignDoc): Uint8Array {
  return enc.encode(goJSON({
    account_number: doc.accountNumber, chain_id: doc.chainId, sequence: doc.sequence,
    fee: { gas_fee: doc.gasFee, gas_wanted: String(doc.gasWanted) },
    msgs: [callJSON(doc.call)], memo: doc.memo ?? "",
  }));
}

export function txBinary(input: { call: Call; gasWanted: number; gasFee: string; pub: Uint8Array; signature: Uint8Array; sessionAddr: string; memo?: string }): Uint8Array {
  const fee = concat([fSint64(1, input.gasWanted), fString(2, input.gasFee)]);
  const sig = concat([fMsg(1, any(KEY_TYPE, encodedKey(input.pub))), fBytes(2, input.signature), fString(3, input.sessionAddr)]);
  return concat([fMsg(1, any("/vm.m_call", callBinary(input.call))), fMsg(2, fee), fMsg(3, sig), fString(4, input.memo ?? "")]);
}

// ---------- the messages the main wallet signs through Adena ----------
/**
 * Adena v1.22.5's page check (validateTransactionMessageOfCreateSession) wants session_key as a
 * protobuf Any whose value is the encoded PubKeySecp256k1 message, as a Uint8Array.
 * spend_period must not be 0: gno-js-client signs "spend_period":"0", the chain leaves a zero out,
 * and the signature no longer matches. One day is used. The key expires long before that.
 */
export type SessionMessage = {
  type: "/auth.m_create_session";
  value: {
    creator: string;
    session_key: { type_url: string; value: Uint8Array };
    expires_at: string;
    allow_paths: string[];
    spend_limit: string;
    spend_period: string;
  };
};

export function createSessionMessage(input: { main: string; pub: Uint8Array; hall: string; expiresAt: number; spendLimit: string }): SessionMessage {
  return {
    type: "/auth.m_create_session",
    value: {
      creator: input.main,
      session_key: { type_url: KEY_TYPE, value: encodedKey(input.pub) },
      expires_at: String(input.expiresAt),
      allow_paths: [`vm/exec:${input.hall}`],
      spend_limit: input.spendLimit,
      spend_period: "86400",
    },
  };
}

/** Revokes the key. Same key shape. Not yet run through Adena. */
export type RevokeMessage = { type: "/auth.m_revoke_session"; value: { creator: string; session_key: { type_url: string; value: Uint8Array } } };

export function revokeSessionMessage(main: string, pub: Uint8Array): RevokeMessage {
  return { type: "/auth.m_revoke_session", value: { creator: main, session_key: { type_url: KEY_TYPE, value: encodedKey(pub) } } };
}
