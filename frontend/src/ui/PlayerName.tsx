// A player as the app shows them: their name from the names realm, with the address as a tooltip,
// or the short address while the wallet has no name yet. Every name on screen is read in batches.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { AppConfig } from "../config";
import { isAccountAddress } from "../gno";
import { NAMES_BATCH, readNames } from "../chain/names";
import { shortAddress } from "./Chrome";

type Names = { nameOf: (address: string) => string; want: (address: string) => void };

const NamesContext = createContext<Names | null>(null);

/** A wallet without a name is asked about again after this long: it gets one when it first plays. */
const RETRY_MS = 30_000;

export function NamesProvider({ config, children }: { config: AppConfig; children: ReactNode }) {
  const [names, setNames] = useState<Map<string, string>>(() => new Map());
  const asked = useRef(new Map<string, number>());
  const queue = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const flush = useCallback(async () => {
    timer.current = undefined;
    const batch = [...queue.current];
    queue.current.clear();
    for (let i = 0; i < batch.length; i += NAMES_BATCH) {
      try {
        const found = await readNames(config, batch.slice(i, i + NAMES_BATCH));
        if (found.size) setNames((previous) => new Map([...previous, ...found]));
      } catch {
        // A failed read leaves short addresses on screen; the next ask tries again.
        for (const address of batch.slice(i, i + NAMES_BATCH)) asked.current.delete(address);
      }
    }
  }, [config]);

  const want = useCallback((address: string) => {
    if (!isAccountAddress(address) || names.has(address)) return;
    const last = asked.current.get(address);
    if (last !== undefined && Date.now() - last < RETRY_MS) return;
    asked.current.set(address, Date.now());
    queue.current.add(address);
    timer.current ??= setTimeout(() => { void flush(); }, 25);
  }, [flush, names]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const value = useMemo<Names>(() => ({ nameOf: (address) => names.get(address) ?? "", want }), [names, want]);
  return <NamesContext.Provider value={value}>{children}</NamesContext.Provider>;
}

/** The wallet's player name, or "" while it has none or it is still being read. */
export function usePlayerName(address: string): string {
  const names = useContext(NamesContext);
  // Asked on every render: the provider skips addresses it knows or asked about recently.
  useEffect(() => { names?.want(address); });
  return names?.nameOf(address) ?? "";
}

export function PlayerName({ address }: { address: string }) {
  const name = usePlayerName(address);
  if (!address) return <>…</>;
  return name
    ? <span className="player-name" title={address}>{name}</span>
    : <abbr className="mono" title={address}>{shortAddress(address)}</abbr>;
}
