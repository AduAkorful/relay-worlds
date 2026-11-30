import { bytesOf, hexOf } from "./anchor";
import { sha256 } from "../lantern/generate";

/** Encrypt the 32-byte pair secret to a new seat key. The result is hex, which the Lobby accepts. */
export async function sealSecret(mine: CryptoKey, recipientHex: string, secret: Uint8Array, context: string): Promise<string> {
  const aes = await aesKey(mine, recipientHex);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const boxed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: bufferOf(iv), additionalData: new TextEncoder().encode(context) }, aes, bufferOf(secret)));
  const out = new Uint8Array(iv.length + boxed.length);
  out.set(iv);
  out.set(boxed, iv.length);
  return hexOf(out);
}

export async function openSecret(mine: CryptoKey, partnerHex: string, sealed: string, context: string): Promise<Uint8Array> {
  if (!/^[0-9a-f]+$/.test(sealed) || sealed.length < 56 || sealed.length % 2 !== 0) throw new Error("Use a sealed key.");
  const raw = new Uint8Array(sealed.length / 2);
  for (let i = 0; i < raw.length; i++) raw[i] = Number.parseInt(sealed.slice(i * 2, i * 2 + 2), 16);
  const aes = await aesKey(mine, partnerHex);
  const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bufferOf(raw.subarray(0, 12)), additionalData: new TextEncoder().encode(context) }, aes, bufferOf(raw.subarray(12)));
  return new Uint8Array(clear);
}

async function aesKey(mine: CryptoKey, theirHex: string): Promise<CryptoKey> {
  const raw = bytesOf(theirHex);
  const their = await crypto.subtle.importKey("raw", raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer, { name: "X25519" }, false, []);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "X25519", public: their }, mine, 256));
  const hashed = await sha256(bits);
  return crypto.subtle.importKey("raw", bufferOf(hashed), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

function bufferOf(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export async function sealRecovery(recipient: string, secret: Uint8Array, context: string) {
  const sender = await crypto.subtle.generateKey({ name: "X25519" }, false, ["deriveBits"]) as CryptoKeyPair;
  const raw = await crypto.subtle.exportKey("raw", sender.publicKey);
  return {
    sender: hexOf(new Uint8Array(raw)),
    sealed: await sealSecret(sender.privateKey, recipient, secret, context),
  };
}
