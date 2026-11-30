import { expect, it } from "vitest";
import { hexOf } from "../../src/keys/anchor";
import { recoveryContext } from "../../src/keys/recovery";
import { openSecret, sealRecovery } from "../../src/keys/seal";

it("allows a later recovery with a new sender key and binds delivery to its request", async () => {
  const first = await crypto.subtle.generateKey({ name: "X25519" }, false, ["deriveBits"]) as CryptoKeyPair;
  const second = await crypto.subtle.generateKey({ name: "X25519" }, false, ["deriveBits"]) as CryptoKeyPair;
  const request = async (key: CryptoKey, version: string) => ({
    recipient: hexOf(new Uint8Array(await crypto.subtle.exportKey("raw", key))), version, sender: "", sealed: "",
  });
  const one = await request(first.publicKey, "1");
  const two = await request(second.publicKey, "2");
  const initial = new Uint8Array(32).fill(42);
  const contextA = recoveryContext("run", "a", one);
  const delivery = await sealRecovery(one.recipient, initial, contextA);
  const recovered = await openSecret(first.privateKey, delivery.sender, delivery.sealed, contextA);
  expect(recovered).toEqual(initial);
  await expect(openSecret(first.privateKey, delivery.sender, delivery.sealed,
    recoveryContext("run", "a", { ...one, version: "2" }))).rejects.toThrow();
  const contextB = recoveryContext("run", "b", two);
  const later = await sealRecovery(two.recipient, recovered, contextB);
  expect(later.sender).not.toBe(delivery.sender);
  await expect(openSecret(second.privateKey, later.sender, later.sealed, contextB)).resolves.toEqual(initial);
});
