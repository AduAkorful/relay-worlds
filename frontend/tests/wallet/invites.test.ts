import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppConfig } from "../../src/config";
import { inviteHref, inviteKey, markInvitesSeen, seenInvites } from "../../src/wallet/invites";

const config: AppConfig = { rpcUrl: "http://rpc.test", chainId: "onyx-1", gnowebUrl: "http://gnoweb.test", directoryPath: "gno.land/r/x/directory" };
const address = `g1${"q".repeat(38)}`;

afterEach(() => vi.unstubAllGlobals());

describe("invitation notices", () => {
  it("links each invitation to its run page", () => {
    expect(inviteHref({ world: "duel", id: "2" })).toBe("/w/duel/run/2");
    expect(inviteKey({ world: "duel", id: "2" })).toBe("duel/2");
  });

  it("remembers announced invitations per chain and wallet", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } });
    expect(seenInvites(config, address).size).toBe(0);
    markInvitesSeen(config, address, ["duel/2"]);
    markInvitesSeen(config, address, ["duel/2", "orchard/5"]);
    expect([...seenInvites(config, address)]).toEqual(["duel/2", "orchard/5"]);
    expect(seenInvites({ ...config, chainId: "dev" }, address).size).toBe(0);
  });

  it("treats unreadable storage as nothing seen", () => {
    vi.stubGlobal("localStorage", { getItem: () => "{oops", setItem: () => { throw new Error("full"); } });
    expect(seenInvites(config, address).size).toBe(0);
    expect(() => markInvitesSeen(config, address, ["duel/2"])).not.toThrow();
  });
});
