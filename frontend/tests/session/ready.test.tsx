import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AppConfig } from "../../src/config";
import { clockLine, parseTiers, tierLabel, tierSummary } from "../../src/chain/tiers";
import { ReadySession, outcomeLine } from "../../src/ui/ReadySession";
import { duelScope, lanternScope, orchardScope } from "../../src/session/scope";
import type { SessionAccount } from "../../src/session/chain";
import { gnot, sessionFrom, type WorldSession } from "../../src/session/useSession";

// The Duel Lobby's Tiers, as realms/lib/duel/spec.gno writes it.
const duelTiers = '[{"id":"gentle","floors":1,"attempts":0,"hintLevels":0,"budget":0,"splitDefault":false,"splitLocked":false,"missPenalty":0,"hintPenalties":[],"moveSeconds":60,"graceSeconds":20},{"id":"standard","floors":1,"attempts":0,"hintLevels":0,"budget":0,"splitDefault":false,"splitLocked":false,"missPenalty":1,"hintPenalties":[],"moveSeconds":60,"graceSeconds":10},{"id":"hard","floors":1,"attempts":0,"hintLevels":0,"budget":0,"splitDefault":false,"splitLocked":false,"missPenalty":2,"hintPenalties":[],"moveSeconds":30,"graceSeconds":10}]';

describe("Duel tiers", () => {
  it("read the move clock and grace", () => {
    const rows = parseTiers(duelTiers);
    expect(rows.map((row) => [row.id, row.moveSeconds, row.graceSeconds])).toEqual([["gentle", 60, 20], ["standard", 60, 10], ["hard", 30, 10]]);
    expect(tierLabel(rows[2]!)).toBe("Hard · 30 s a move");
    expect(clockLine(rows[1]!)).toBe("60 seconds a move, then 10 seconds of grace.");
    expect(tierSummary(rows[0]!)).toBe("60 seconds a move, then 20 seconds of grace. Dawn moves first. No hints.");
  });

  it("leave Lantern tiers without a clock", () => {
    const rows = parseTiers('[{"id":"gentle","floors":3,"splitDefault":false,"splitLocked":false}]');
    expect(rows[0]!.moveSeconds).toBe(0);
    expect(tierLabel(rows[0]!)).toBe("Gentle · 3 floors");
  });

  it("refuse half a clock or a zero move time", () => {
    expect(() => parseTiers('[{"id":"gentle","floors":1,"splitDefault":false,"splitLocked":false,"moveSeconds":60}]')).toThrow("move clock");
    expect(() => parseTiers('[{"id":"gentle","floors":1,"splitDefault":false,"splitLocked":false,"moveSeconds":0,"graceSeconds":10}]')).toThrow("move clock");
  });
});

describe("the hall's session card", () => {
  const account: SessionAccount = { accountNumber: "57", sequence: "3", expiresAt: 1_700_021_600, spendLimit: 19_200_000n, spendUsed: 4_350_000n, allowPaths: ["vm/exec:gno.land/r/test/duel/hall/v1"] };

  it("counts the moves the cap still pays for", () => {
    // 4.35M spent over 3 moves is 1.45M a move, fee and storage together: 14.85M left pays for 10.
    expect(sessionFrom({ state: "ready", account, fee: 160_000n }, null)).toEqual({ status: "ready", key: null, expiresAt: 1_700_021_600, capLeft: 14_850_000n, movesLeft: 10, message: "" });
    expect(sessionFrom({ state: "ready", account: { ...account, sequence: "0", spendUsed: 0n }, fee: 160_000n }, null).movesLeft).toBe(-1);
    expect(sessionFrom({ state: "missing" }, null).status).toBe("none");
    expect(sessionFrom({ state: "spent" }, null).status).toBe("spent");
  });

  it("writes GNOT for people", () => {
    expect(gnot(19_200_000n)).toBe("19.2 GNOT");
    expect(gnot(160_000n)).toBe("0.16 GNOT");
    expect(gnot(2_000_000n)).toBe("2 GNOT");
  });

  it("says what each wallet answer means", () => {
    expect(outcomeLine({ kind: "unsupported" })).toContain("one wallet popup per move");
    expect(outcomeLine({ kind: "rejected" })).toBe("The wallet declined the key. Nothing was sent.");
    expect(outcomeLine({ kind: "ready" })).toBe("");
  });

  const config = { rpcUrl: "http://127.0.0.1:26757", chainId: "dev" } as AppConfig;
  const render = (session: WorldSession) => renderToStaticMarkup(
    <ReadySession config={config} scope={duelScope({ hall: "gno.land/r/test/duel/hall/v1", vault: "gno.land/r/test/duel/vault/v1" })} without="a slow approval can lose on time" session={session} nodeDown={false} onRegister={async () => ({ kind: "ready" })} onForget={async () => ({ kind: "ready" })} onSheet={() => undefined} onConnect={() => undefined} />,
  );

  it("asks for the key, with the risk, before there is one", () => {
    const html = render({ status: "none", key: null, expiresAt: 0, capLeft: 0n, movesLeft: -1, message: "" });
    expect(html).toContain("Ready the hall");
    expect(html).toContain("Approve the session key");
    expect(html).toContain("Anyone who copies this browser");
  });

  it("shows a ready key with what is left, and ways to drop it", () => {
    const html = render({ status: "ready", key: null, expiresAt: 1_700_021_600, capLeft: 14_850_000n, movesLeft: 10, message: "" });
    expect(html).toContain("The hall is ready");
    expect(html).toContain("14.85 GNOT of the cap is left, about 10 more moves");
    expect(html).toContain("Revoke it");
    expect(html).not.toContain("Approve the session key");
  });

  it("asks again once the key has expired or is spent", () => {
    expect(render({ status: "expired", key: null, expiresAt: 0, capLeft: 0n, movesLeft: -1, message: "" })).toContain("The key has expired.");
    expect(render({ status: "spent", key: null, expiresAt: 0, capLeft: 0n, movesLeft: -1, message: "" })).toContain("spending cap is used up");
  });
});

describe("each world's session scope", () => {
  const lantern = lanternScope({ signal: "gno.land/r/p/lantern/signal/v1", switches: "gno.land/r/p/lantern/switch_room/v1", vault: "gno.land/r/p/lantern/vault/v1" });
  const orchard = orchardScope({ hillside: "gno.land/r/p/orchard/hillside/v1", vault: "gno.land/r/p/orchard/vault/v1" });
  const duel = duelScope({ hall: "gno.land/r/p/duel/hall/v1", vault: "gno.land/r/p/duel/vault/v1" });

  it("names only that world's move realms, never a Lobby or another world", () => {
    expect(lantern.paths).toEqual(["gno.land/r/p/lantern/signal/v1", "gno.land/r/p/lantern/switch_room/v1", "gno.land/r/p/lantern/vault/v1"]);
    expect(orchard.paths).toEqual(["gno.land/r/p/orchard/hillside/v1", "gno.land/r/p/orchard/vault/v1"]);
    expect(duel.paths).toEqual(["gno.land/r/p/duel/hall/v1"]);
    for (const scope of [lantern, orchard, duel]) expect(scope.paths.some((path) => path.includes("/lobby/"))).toBe(false);
  });

  it("asks less gas for Lantern and Orchard moves than for a Duel move", () => {
    expect(lantern.gas).toBe(40_000_000);
    expect(orchard.gas).toBe(40_000_000);
    expect(duel.gas).toBe(80_000_000);
  });

  it("words the card for the world", () => {
    const html = renderToStaticMarkup(
      <ReadySession config={{ rpcUrl: "", chainId: "dev" } as AppConfig} scope={orchard} session={{ status: "none", key: null, expiresAt: 0, capLeft: 0n, movesLeft: -1, message: "" }} nodeDown={false} onRegister={async () => ({ kind: "ready" })} onForget={async () => ({ kind: "ready" })} onSheet={() => undefined} onConnect={() => undefined} />,
    );
    expect(html).toContain("Ready the hillside");
    expect(html).toContain("your plantings in this world");
    expect(html.replace(/class="[^"]*"/g, "")).not.toMatch(/\bhall\b/);
  });
});
