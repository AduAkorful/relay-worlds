/** k_f for one floor. Hashing it once yields k_{f-1}, and k_0 is the anchor. */
export async function floorKey(secret: Uint8Array, runId: bigint, floors: number, floor: number): Promise<Uint8Array> {
  if (secret.length !== 32) throw new Error("The pair secret must be 32 bytes.");
  if (runId < 1n || floors < 1 || floor < 1 || floor > floors) throw new Error("That floor cannot take a key.");
  let key = await digest(secret, runId);
  for (let i = 0; i < floors - floor; i++) key = new Uint8Array(await crypto.subtle.digest("SHA-256", bufferOf(key)));
  return key;
}

/** k_0 for a split run: SHA-256(secret ‖ runID), then one SHA-256 per floor down to the anchor. */
export async function floorAnchor(secret: Uint8Array, runId: bigint, floors: number): Promise<Uint8Array> {
  if (secret.length !== 32) throw new Error("The pair secret must be 32 bytes.");
  if (runId < 1n || floors < 1 || floors > 64) throw new Error("That run cannot take an anchor.");
  let key = await digest(secret, runId);
  for (let i = 0; i < floors; i++) key = new Uint8Array(await crypto.subtle.digest("SHA-256", bufferOf(key)));
  return key;
}

async function digest(secret: Uint8Array, runId: bigint): Promise<Uint8Array> {
  const body = new Uint8Array(secret.length + 8);
  body.set(secret);
  new DataView(body.buffer).setBigUint64(secret.length, runId);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bufferOf(body)));
}

function bufferOf(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export function hexOf(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function bytesOf(hex: string): Uint8Array {
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error("Use a 32-byte key.");
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
