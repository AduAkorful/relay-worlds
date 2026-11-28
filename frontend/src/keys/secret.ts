const dbName = "relay-worlds";
const storeName = "run-secrets";

export async function saveRunSecret(id: string, secret: Uint8Array): Promise<void> {
  const copy = new Uint8Array(secret);
  await withStore("readwrite", (store) => store.put(copy, id));
}

export async function loadRunSecret(id: string): Promise<Uint8Array | null> {
  const value = await withStore("readonly", (store) => store.get(id));
  return value instanceof Uint8Array ? value : null;
}

function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(dbName, 2);
    open.onupgradeneeded = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains("floor-keys")) db.createObjectStore("floor-keys");
      if (!db.objectStoreNames.contains(storeName)) db.createObjectStore(storeName);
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
