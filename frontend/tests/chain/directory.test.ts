import { describe, expect, it } from "vitest";
import { parseGuestRooms, parseWorlds } from "../../src/chain/directory";

const lobby = "gno.land/r/g1pub/relay_worlds/lantern/lobby/v1";
const record = "gno.land/r/g1pub/relay_worlds/lantern/record/v1";
const hub = "gno.land/r/g1pub/relay_worlds/lantern/hub/v1";

describe("parseWorlds", () => {
  it("reads the directory world array", () => {
    const json = JSON.stringify([
      { kind: "world", id: "lantern", name: "The Lantern Relay", status: "live", lobby, record, hub },
    ]);
    expect(parseWorlds(json)).toEqual([
      { id: "lantern", name: "The Lantern Relay", status: "live", lobby, record, hub },
    ]);
  });

  it("refuses a row that is not a world or has a path the app cannot open", () => {
    expect(() => parseWorlds(JSON.stringify([{ kind: "guest", id: "lantern" }]))).toThrow("unexpected world");
    expect(() => parseWorlds(JSON.stringify([
      { kind: "world", id: "Lantern", name: "X", status: "live", lobby, record, hub },
    ]))).toThrow("cannot open");
  });
});

describe("parseGuestRooms", () => {
  it("reads visible guest rooms for the requested world", () => {
    const json = JSON.stringify([
      { kind: "guest", world: "lantern", path: "gno.land/r/g1pub/relay_worlds/lantern/bonus/v1", title: "The keeper's epilogue" },
    ]);
    expect(parseGuestRooms(json, "lantern")).toEqual([
      { world: "lantern", path: "gno.land/r/g1pub/relay_worlds/lantern/bonus/v1", title: "The keeper's epilogue" },
    ]);
  });

  it("refuses a room for another world", () => {
    const json = JSON.stringify([
      { kind: "guest", world: "harbor", path: "gno.land/r/g1pub/relay_worlds/harbor/bonus/v1", title: "A room" },
    ]);
    expect(() => parseGuestRooms(json, "lantern")).toThrow("cannot open");
  });
});
