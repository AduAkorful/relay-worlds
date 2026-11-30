import { describe, expect, it } from "vitest";
import { makeSeatCode, parseSeatRows, seatCodeFromHash, seatHash, seatLink } from "../../src/chain/seats";

const row = '{"id":7,"world":"lantern","tier":"gentle","split":false,"seat":"","accepted":false,"created":80,"acceptedAt":0,"stake":0,"funded":false,"ready":false,"seatOpen":true,"coded":false,"withdrawn":false}';

describe("open seats", () => {
  it("reads the Lobby's rows, flags included", () => {
    const [seat] = parseSeatRows(`[${row}]`);
    expect(seat).toMatchObject({ id: "7", world: "lantern", tier: "gentle", seatOpen: true, coded: false, withdrawn: false, accepted: false });
  });

  it("refuses a row without the open-seat flags", () => {
    expect(() => parseSeatRows(`[${row.replace(',"withdrawn":false', "")}]`)).toThrow("flag");
    expect(() => parseSeatRows('{"id":1}')).toThrow("not a list");
  });

  it("hashes a code the way the Lobby checks it", async () => {
    // The standard SHA-256 test vector for "abc".
    expect(await seatHash("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    const code = makeSeatCode();
    expect(code).toMatch(/^[0-9a-f]{64}$/);
    expect(makeSeatCode()).not.toBe(code);
  });

  it("carries the code only in the fragment", () => {
    const code = "a".repeat(64);
    const link = seatLink("https://relay.example", "lantern", "7", code);
    expect(link).toBe(`https://relay.example/w/lantern/run/7#seat=${code}`);
    expect(seatCodeFromHash(new URL(link).hash)).toBe(code);
    expect(seatCodeFromHash("#seat=short")).toBe("");
    expect(seatLink("https://relay.example", "lantern", "7", "")).toBe("https://relay.example/w/lantern/run/7");
  });
});
