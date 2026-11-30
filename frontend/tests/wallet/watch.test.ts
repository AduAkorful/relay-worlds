import { afterEach, expect, it, vi } from "vitest";
import type { AppConfig } from "../../src/config";
import type { TxOutcome } from "../../src/chain/tx";
import { readTx } from "../../src/chain/tx";
import { loadPending } from "../../src/wallet/pending";
import { remember } from "../../src/wallet/watch";

vi.mock("../../src/chain/tx", async (original) => ({
  ...await original<typeof import("../../src/chain/tx")>(),
  readTx: vi.fn(),
}));

afterEach(() => { vi.unstubAllGlobals(); });

it("keeps an outstanding transaction while a different receipt lands first", async () => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    get length() { return values.size; },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  const receipts = new Map<string, (outcome: TxOutcome) => void>();
  vi.mocked(readTx).mockImplementation((_url, hash) => new Promise((resolve) => receipts.set(hash, resolve)));
  const config: AppConfig = { rpcUrl: "rpc", gnowebUrl: "web", directoryPath: "directory", chainId: "test" };
  const move = { kind: "move" as const, hash: "first", action: "Solve", address: "seat-a",
    target: "signal", worldId: "lantern", runId: "1" };
  remember(config, move);
  remember(config, { ...move, hash: "second", address: "seat-b", runId: "2" });
  receipts.get("second")?.({ state: "confirmed", height: "10" });
  await vi.waitFor(() => expect(loadPending().map(({ hash }) => hash)).toEqual(["first"]));
  receipts.get("first")?.({ state: "failed", message: "Declined." });
  await vi.waitFor(() => expect(loadPending()).toEqual([]));
});
