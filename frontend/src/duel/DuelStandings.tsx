// The Duel's table of players per tier, from the record's `Standings`. A game counts once
// either player records its verdict at the door.

import { useEffect, useState } from "react";
import { readStandings, type StandingRow } from "../chain/board";
import { readTiers, tierLabel, type TierRow } from "../chain/tiers";
import type { AppConfig } from "../config";
import { shortAddress } from "../ui/Chrome";

const PAGE = 20;

export function DuelStandings({ config, lobby, record, you }: { config: AppConfig; lobby: string; record: string; you: string }) {
  const [tiers, setTiers] = useState<TierRow[] | null>(null);
  const [tierId, setTierId] = useState("");
  const [rows, setRows] = useState<StandingRow[] | null>(null);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState("");
  const selected = tiers?.some((row) => row.id === tierId) ? tierId : tiers?.[0]?.id ?? "";

  useEffect(() => {
    const controller = new AbortController();
    setTiers(null);
    setError("");
    void readTiers(config, lobby, controller.signal).then((next) => {
      if (!controller.signal.aborted) setTiers(next);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "The table could not be read.");
    });
    return () => controller.abort();
  }, [config, lobby]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    setRows(null);
    setError("");
    void readStandings(config, record, selected, offset, controller.signal).then((next) => {
      if (!controller.signal.aborted) setRows(next);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "The table could not be read.");
    });
    return () => controller.abort();
  }, [config, record, selected, offset]);

  return (
    <section className="board" id="board" aria-label="The table">
      <div className="shelf-head"><span className="eyebrow">The table</span></div>
      {tiers && tiers.length > 0 && (
        <div className="segmented" role="tablist" aria-label="Tier">
          {tiers.map((row) => (
            <button key={row.id} type="button" role="tab" aria-selected={row.id === selected} onClick={() => { setTierId(row.id); setOffset(0); }}>{tierLabel(row)}</button>
          ))}
        </div>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
      {!error && rows === null ? (
        <div className="run-list" aria-busy="true">
          <div className="skeleton" />
          <p className="chain-status"><span className="chain-dot" />Reading the table…</p>
        </div>
      ) : !error && rows?.length === 0 ? (
        <p className="board-empty">No game in this tier has a recorded verdict yet.</p>
      ) : !error && rows && (
        <ol className="board-list duel-table-list">
          {rows.map((row) => (
            <li key={row.player} className={row.player === you ? "is-you" : undefined}>
              <span className="board-rank">{row.rank}</span>
              <span className="board-seat">
                <b>{row.player === you ? "You" : "Player"}</b>
                <abbr className="mono" title={row.player}>{shortAddress(row.player)}</abbr>
              </span>
              <span className="board-facts">
                <span>{row.points} {row.points === 1 ? "point" : "points"}</span>
                <span>{row.wins} won</span>
                <span>{row.draws} drawn</span>
                <span>{row.losses} lost</span>
              </span>
            </li>
          ))}
        </ol>
      )}
      {(offset > 0 || rows?.length === PAGE) && <div className="action-buttons">
        <button className="quiet-button" disabled={offset === 0 || rows === null} onClick={() => setOffset(offset - PAGE)}>Higher places</button>
        <button className="quiet-button" disabled={rows?.length !== PAGE} onClick={() => setOffset(offset + PAGE)}>Lower places</button>
      </div>}
      <p className="board-note">A win is two points and a draw is one. More points come first, then fewer losses. A game counts once either player records its verdict.</p>
    </section>
  );
}
