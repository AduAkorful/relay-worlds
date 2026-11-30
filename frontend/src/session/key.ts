// The page's session key for one wallet on one world's realms.
// The secret is raw bytes in IndexedDB: WebCrypto has no secp256k1, so it cannot be a
// non-extractable key. Whoever can read this browser's storage can sign as the session
// until it expires or is revoked. It never goes into a URL, a log or a request.

import { secp256k1 } from "@noble/curves/secp256k1.js";
import { addressOf } from "./codec";

export type SessionKey = { secret: Uint8Array; pub: Uint8Array; address: string };

/** What the page remembers about a key it asked the wallet to register. */
export type StoredSession = { secret: Uint8Array; expiresAt: number; spendLimit: string };

export function newSessionKey(): SessionKey {
  return sessionFromSecret(secp256k1.utils.randomSecretKey());
}

export function sessionFromSecret(secret: Uint8Array): SessionKey {
  const pub = secp256k1.getPublicKey(secret, true);
  return { secret, pub, address: addressOf(pub) };
}

/** One key per chain, main wallet and set of realms (comma-joined, so one realm reads as before). */
export function storeName(chainId: string, main: string, realms: string): string {
  return `${chainId}|${main}|${realms}`;
}

const DB = "relay-worlds-session";
const STORE = "keys";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("This browser can't keep a session key."));
      return;
    }
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("This browser can't keep a session key."));
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = action(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("The session key store failed."));
    });
  } finally {
    db.close();
  }
}

export async function loadSession(name: string): Promise<StoredSession | null> {
  const value = (await run("readonly", (store) => store.get(name))) as unknown;
  if (!value || typeof value !== "object") return null;
  const stored = value as Partial<StoredSession>;
  if (!(stored.secret instanceof Uint8Array) || stored.secret.length !== 32 || typeof stored.expiresAt !== "number" || typeof stored.spendLimit !== "string") return null;
  return { secret: stored.secret, expiresAt: stored.expiresAt, spendLimit: stored.spendLimit };
}

export async function saveSession(name: string, session: StoredSession): Promise<void> {
  await run("readwrite", (store) => store.put(session, name));
}

export async function forgetSession(name: string): Promise<void> {
  await run("readwrite", (store) => store.delete(name));
}
