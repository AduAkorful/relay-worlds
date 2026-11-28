import { describe, expect, it } from "vitest";
import { parseClue, readReplay } from "../chain/clue";
import { actingSeat, roomPaths } from "../chain/rooms";
import { floorAnchor, floorKey, hexOf } from "../keys/anchor";
import { floorSeed, generateCode, generateOrder, hintSentence, openKey, puzzleVersion, sha256 } from "./generate";

const lobby = "gno.land/r/example/relay_worlds/lantern/lobby/v1";

describe("a floor", () => {
  it("finds the rooms beside the lobby", () => {
    expect(roomPaths(lobby)).toEqual({
      signal: "gno.land/r/example/relay_worlds/lantern/signal/v1",
      switches: "gno.land/r/example/relay_worlds/lantern/switch_room/v1",
      vault: "gno.land/r/example/relay_worlds/lantern/vault/v1",
    });
    expect(roomPaths("gno.land/r/example/other/v1")).toBeNull();
  });

  it("swaps the acting seat each floor", () => {
    expect(actingSeat(1, "code")).toBe("a");
    expect(actingSeat(1, "sequence")).toBe("b");
    expect(actingSeat(2, "code")).toBe("b");
    expect(actingSeat(2, "sequence")).toBe("a");
  });

  it("links the first floor key to the anchor", async () => {
    const secret = new Uint8Array(32).fill(1);
    const key = await floorKey(secret, 12n, 3, 1);
    const anchor = await floorAnchor(secret, 12n, 3);
    expect(hexOf(await sha256(key))).toBe(hexOf(anchor));
    expect(hexOf(anchor)).toBe("71eb9a5d196891095452b6ce721e896f644a2fd18f9df30ea3d69095b2d0f2c9");
  });

  it("matches the shared fixtures", async () => {
    const fixtures = {
      puzzleVersion: "5a885a924ba3bff28d7c6ec3db30fc32142c92cc27e02827793ef7784d26e5d5",
      salt: "lantern-v1",
      cases: [
        { runID: 12, floor: 1, code: "YARD|ivory,white,indigo,violet|Y:ivory,A:white,R:indigo,D:violet", order: "3 2 1 4" },
        { runID: 12, floor: 2, code: "REEF|teal,ivory,ivory,violet|R:teal,E:ivory,F:violet", order: "2 3 1 4" },
        { runID: 3, floor: 7, code: "KEYHOLES|slate,teal,rose,sage,violet,indigo,teal,coral|K:slate,E:teal,Y:rose,H:sage,O:violet,L:indigo,S:coral", order: "3 1 2 4 6 5" },
      ],
    };
    expect(await puzzleVersion()).toBe(fixtures.puzzleVersion);
    const key = await openKey();
    for (const item of fixtures.cases) {
      const seed = await floorSeed(fixtures.salt, item.runID, item.floor);
      const code = await generateCode(seed, key, item.code.split("|")[0]?.length ?? 0);
      const order = await generateOrder(seed, code.word, item.order.split(" ").length);
      expect(code.text).toBe(item.code);
      expect(order.join(" ")).toBe(item.order);
    }
  });

  it("reads an open clue and a hint", () => {
    const clue = parseClue("YARD|ivory,white,indigo,violet|Y:ivory,A:white,R:indigo,D:violet\n3 2 1 4");
    expect(clue.word).toBe("YARD");
    expect(clue.order).toEqual([3, 2, 1, 4]);
    expect(hintSentence("code", 2, clue.word, clue.order)).toBe("The first letter is Y.");
    expect(hintSentence("sequence", 1, clue.word, clue.order)).toBe("The order was shown to the player who solved the code.");
    const replay = readReplay("YARD|ivory,white,indigo,violet|Y:ivory,A:white,R:indigo,D:violet\n\nThis floor is not solved yet.");
    expect(replay?.clue.word).toBe("YARD");
    expect(replay?.clue.order).toEqual([]);
    expect(replay?.prose).toBe("This floor is not solved yet.");
    expect(readReplay("Sealed until this floor is solved.")).toBeNull();
  });
});
