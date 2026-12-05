import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppConfig } from "../../src/config";

const config: AppConfig = { rpcUrl: "http://rpc.test", chainId: "onyx-1", gnowebUrl: "http://gnoweb.test", directoryPath: "gno.land/r/x/directory" };
const address = `g1${"q".repeat(38)}`;

function adena(chainId = "onyx-1") {
  const ok = { code: 0, status: "success", type: "SUCCESS" };
  return {
    AddEstablish: vi.fn(async () => ok),
    GetAccount: vi.fn(async () => ({ ...ok, type: "GET_ACCOUNT", data: { address, chainId, status: "ACTIVE" } })),
    SwitchNetwork: vi.fn(async () => ok),
    DoContract: vi.fn(async () => ok),
  };
}

function stubPage() {
  const listeners: Record<string, (() => void)[]> = {};
  const target = { addEventListener: (name: string, fn: () => void) => { (listeners[name] ??= []).push(fn); } };
  vi.stubGlobal("window", { ...target, setTimeout: globalThis.setTimeout.bind(globalThis) });
  vi.stubGlobal("document", { ...target, visibilityState: "visible" });
  return listeners;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("wallet on a fresh page", () => {
  it("finds an Adena that injects after the page started", async () => {
    vi.useFakeTimers();
    stubPage();
    const account = await import("../../src/wallet/account");
    account.watchWallet(config);
    expect(account.getSnapshot().wallet.kind).toBe("disconnected");
    await vi.advanceTimersByTimeAsync(750);
    vi.stubGlobal("adena", adena());
    await vi.advanceTimersByTimeAsync(300);
    expect(account.getSnapshot().wallet).toMatchObject({ kind: "connected", address });
  });

  it("stops waiting for a browser with no Adena", async () => {
    vi.useFakeTimers();
    stubPage();
    const account = await import("../../src/wallet/account");
    account.watchWallet(config);
    await vi.advanceTimersByTimeAsync(account.ADENA_WAIT_MS + 1000);
    vi.stubGlobal("adena", adena());
    await vi.advanceTimersByTimeAsync(1000);
    expect(account.getSnapshot().wallet.kind).toBe("disconnected");
  });

  it("connects on returning to the tab, but not after Disconnect", async () => {
    const listeners = stubPage();
    const wallet = adena();
    wallet.GetAccount.mockResolvedValueOnce({ code: 2000, status: "failure", type: "WALLET_LOCKED" } as never);
    vi.stubGlobal("adena", wallet);
    const account = await import("../../src/wallet/account");
    account.watchWallet(config);
    await vi.waitFor(() => expect(wallet.GetAccount).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(account.getSnapshot().wallet.kind).toBe("disconnected");
    listeners.focus!.forEach((fn) => fn());
    await vi.waitFor(() => expect(account.getSnapshot().wallet.kind).toBe("connected"));
    account.disconnectAccount();
    listeners.focus!.forEach((fn) => fn());
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(account.getSnapshot().wallet.kind).toBe("disconnected");
  });
});
