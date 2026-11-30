import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { AppConfig } from "../../src/config";
import { namesPath, parseNames } from "../../src/chain/names";
import { PlayerName } from "../../src/ui/PlayerName";
import { parseSeatRow } from "../../src/chain/seats";

const a = "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5";
const b = "g1k2wudgz52w4j5admxsqtsj6ke73h9sz3f6rt7m";

describe("player names", () => {
  it("find the names realm beside the directory", () => {
    expect(namesPath({ directoryPath: "gno.land/r/x/relay_worlds/directory/v1" } as AppConfig)).toBe("gno.land/r/x/relay_worlds/names/v1");
    expect(namesPath({ directoryPath: "gno.land/r/x/elsewhere" } as AppConfig)).toBe("");
  });

  it("keep only well-formed addresses and names", () => {
    const names = parseNames(JSON.stringify({ [a]: "Amber Heron 4271", [b]: "<b>bold</b> 1", nope: "Calm Otter 1000" }));
    expect([...names]).toEqual([[a, "Amber Heron 4271"]]);
    expect(parseNames("{}").size).toBe(0);
    expect(() => parseNames("[]")).toThrow("names realm");
  });

  it("show the short address until a name is read", () => {
    const html = renderToStaticMarkup(<PlayerName address={a} />);
    expect(html).toContain("g1jg8mtu…sqf5");
    expect(html).toContain(`title="${a}"`);
    expect(renderToStaticMarkup(<PlayerName address="" />)).toBe("…");
  });

  it("read who posted an open seat", () => {
    const row = { id: 3, world: "lantern", tier: "gentle", split: false, accepted: false, created: 9, seatOpen: true, coded: false, withdrawn: false };
    expect(parseSeatRow({ ...row, playerA: a }).playerA).toBe(a);
    expect(parseSeatRow({ ...row, playerA: "x" }).playerA).toBe("");
    expect(parseSeatRow(row).playerA).toBe("");
  });
});
