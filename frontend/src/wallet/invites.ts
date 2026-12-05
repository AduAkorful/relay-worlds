// Pending invitations for the connected wallet, read from every listed world's Lobby. The Lobby keeps an
// inbox per wallet and removes a run from it on acceptance, dismissal or withdrawal, so the inbox is the
// whole answer: nothing is stored in the browser except which invitations were already announced.

import { useEffect, useState } from "react";
import type { AppConfig } from "../config";
import { useCatalog } from "../chain/catalog";
import { readRuns, type ListedRun } from "../chain/runs";
import { readSeat } from "../chain/seats";

export type Invite = ListedRun & { worldName: string; from: string };

/** How often a connected page asks again, so an invitation sent while the page is open shows up. */
export const INVITE_POLL_MS = 20_000;

export function useInvites(config: AppConfig, address: string): Invite[] {
  const catalog = useCatalog(config);
  const [invites, setInvites] = useState<Invite[]>([]);

  useEffect(() => {
    if (!address || !catalog.worlds) { setInvites([]); return; }
    const worlds = catalog.worlds.filter((world) => world.status !== "soon" && world.status !== "retired");
    let controller = new AbortController();
    const read = async () => {
      controller.abort();
      controller = new AbortController();
      const signal = controller.signal;
      try {
        const lists = await Promise.all(worlds.map(async (world) => {
          const rows = await readRuns(config, world.lobby, address, signal, true).catch(() => [] as ListedRun[]);
          return Promise.all(rows.filter((row) => !row.accepted).map(async (row) => {
            const seat = await readSeat(config, world.lobby, row.id, signal).catch(() => null);
            return { ...row, worldName: world.name, from: seat?.playerA ?? "" };
          }));
        }));
        if (signal.aborted) return;
        setInvites(lists.flat().sort((a, b) => b.created - a.created));
      } catch {
        // A failed read keeps the last list; the next poll asks again.
      }
    };
    void read();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void read(); }, INVITE_POLL_MS);
    const onVisible = () => { if (document.visibilityState === "visible") void read(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [config, address, catalog.worlds]);

  return invites;
}

function seenKey(config: AppConfig, address: string): string {
  return `relay-worlds:invites-seen:${config.chainId}:${address}`;
}

export function seenInvites(config: AppConfig, address: string): Set<string> {
  try {
    const raw = localStorage.getItem(seenKey(config, address));
    const list: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(list) ? list.filter((item): item is string => typeof item === "string") : []);
  } catch {
    return new Set();
  }
}

export function markInvitesSeen(config: AppConfig, address: string, ids: string[]): void {
  try {
    const seen = seenInvites(config, address);
    for (const id of ids) seen.add(id);
    localStorage.setItem(seenKey(config, address), JSON.stringify([...seen].slice(-200)));
  } catch {
    // Private windows may refuse storage; the notice then shows again on the next page.
  }
}

export function inviteKey(invite: Pick<Invite, "world" | "id">): string {
  return `${invite.world}/${invite.id}`;
}

export function inviteHref(invite: Pick<Invite, "world" | "id">): string {
  return `/w/${invite.world}/run/${invite.id}`;
}
