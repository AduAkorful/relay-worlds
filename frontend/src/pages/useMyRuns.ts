import { useEffect, useState } from "react";
import type { DirectoryWorld } from "../chain/directory";
import { readRuns, type ListedRun } from "../chain/runs";
import type { AppConfig } from "../config";

export function useMyRuns(config: AppConfig, worlds: DirectoryWorld[] | null, address: string, incoming = false, offset = 0) {
  const [rows, setRows] = useState<ListedRun[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!address) {
      setRows([]);
      setError("");
      return;
    }
    if (!worlds) return;
    const controller = new AbortController();
    const targets = worlds.filter((world) => world.status !== "soon");
    setRows(null);
    setError("");
    void Promise.all(targets.map((world) => readRuns(config, world.lobby, address, controller.signal, incoming, offset))).then((lists) => {
      if (controller.signal.aborted) return;
      const merged = lists.flat().sort((a, b) => b.created - a.created || Number(b.id) - Number(a.id));
      setMore(lists.some((list) => list.length === 50));
      setRows(merged);
    }).catch((cause: unknown) => {
      if (controller.signal.aborted) return;
      setRows([]);
      setError(cause instanceof Error ? cause.message : "Your runs could not be read.");
    });
    return () => controller.abort();
  }, [config, worlds, address, incoming, offset]);

  return { rows, more, pending: Boolean(address) && rows === null && !error, error };
}
