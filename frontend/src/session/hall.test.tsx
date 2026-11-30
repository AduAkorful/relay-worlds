import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AppConfig } from "../config";
import { clockLine, parseTiers, tierLabel, tierSummary } from "../chain/tiers";
import { ReadyHall, outcomeLine } from "../duel/ReadyHall";
import type { SessionAccount } from "./chain";
import { gnot, hallFrom, type HallSession } from "./useHallSession";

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
    expect(hallFrom({ state: "ready", account, fee: 160_000n }, null)).toEqual({ status: "ready", key: null, expiresAt: 1_700_021_600, movesLeft: 92, message: "" });
    expect(hallFrom({ state: "missing" }, null).status).toBe("none");
    expect(hallFrom({ state: "spent" }, null).status).toBe("spent");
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
  const render = (session: HallSession) => renderToStaticMarkup(
    <ReadyHall config={config} session={session} nodeDown={false} onRegister={async () => ({ kind: "ready" })} onForget={async () => ({ kind: "ready" })} onSheet={() => undefined} onConnect={() => undefined} />,
  );

  it("asks for the key, with the risk, before there is one", () => {
    const html = render({ status: "none", key: null, expiresAt: 0, movesLeft: 0, message: "" });
    expect(html).toContain("Ready the hall");
    expect(html).toContain("Approve the session key");
    expect(html).toContain("Anyone who copies this browser");
  });

  it("shows a ready key with what is left, and ways to drop it", () => {
    const html = render({ status: "ready", key: null, expiresAt: 1_700_021_600, movesLeft: 92, message: "" });
    expect(html).toContain("The hall is ready");
    expect(html).toContain("about 92 more moves");
    expect(html).toContain("Revoke it");
    expect(html).not.toContain("Approve the session key");
  });

  it("asks again once the key has expired or is spent", () => {
    expect(render({ status: "expired", key: null, expiresAt: 0, movesLeft: 0, message: "" })).toContain("The key has expired.");
    expect(render({ status: "spent", key: null, expiresAt: 0, movesLeft: 0, message: "" })).toContain("fee cap is used up");
  });
});
