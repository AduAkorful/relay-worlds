import { bytesOf, hexOf } from "./anchor";

const dbName = "relay-worlds";
const storeName = "floor-keys";

export type FloorKey = { publicHex: string };

/** An X25519 pair. The private key stays in this browser. The public key is 32 raw bytes, hex. */
export async function makeFloorKey(): Promise<FloorKey> {
  if (!crypto.subtle?.generateKey) throw new Error("This browser can't keep a floor key.");
  let pair: CryptoKeyPair;
  try {
    pair = await crypto.subtle.generateKey({ name: "X25519" }, false, ["deriveBits"]) as CryptoKeyPair;
  } catch {
    throw new Error("This browser can't keep a floor key.");
  }
  let raw: ArrayBuffer;
  try {
    raw = await crypto.subtle.exportKey("raw", pair.publicKey);
  } catch {
    throw new Error("This browser can't keep a floor key.");
  }
  const publicHex = hexOf(new Uint8Array(raw));
  await saveKey(publicHex, pair.privateKey);
  return { publicHex };
}

/** ECDH shared secret for this browser's key and the partner's public key. */
export async function pairSecret(publicHex: string, partnerHex: string): Promise<Uint8Array> {
  const mine = await loadKey(publicHex);
  if (!mine) throw new Error("This browser doesn't have the key for that seat.");
  const raw = bytesOf(partnerHex);
  const partner = await crypto.subtle.importKey("raw", raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer, { name: "X25519" }, false, []);
  const bits = await crypto.subtle.deriveBits({ name: "X25519", public: partner }, mine, 256);
  return new Uint8Array(bits);
}

function saveKey(publicHex: string, privateKey: CryptoKey): Promise<void> {
  return withStore("readwrite", (store) => store.put(privateKey, publicHex)).then(() => undefined);
}

export function loadPrivateKey(publicHex: string): Promise<CryptoKey | null> {
  return loadKey(publicHex);
}

function loadKey(publicHex: string): Promise<CryptoKey | null> {
  return withStore("readonly", (store) => store.get(publicHex)).then((value) => value instanceof CryptoKey ? value : null);
}

function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(dbName, 2);
    open.onupgradeneeded = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains(storeName)) db.createObjectStore(storeName);
      if (!db.objectStoreNames.contains("run-secrets")) db.createObjectStore("run-secrets");
    };
    open.onerror = () => reject(open.error ?? new Error("The floor key could not be stored."));
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(storeName, mode);
      const request = run(tx.objectStore(storeName));
      tx.onabort = () => {
        db.close();
        reject(tx.error ?? request.error ?? new Error("The floor key could not be stored."));
      };
      tx.oncomplete = () => {
        db.close();
        resolve(request.result);
      };
    };
  });
}
