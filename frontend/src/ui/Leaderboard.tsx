import { useEffect, useState } from "react";
import { readBoard, type BoardRow } from "../chain/board";
import { isOpenTier, readTiers, type TierRow } from "../chain/tiers";
import type { AppConfig } from "../config";
import { shortAddress } from "./Chrome";

/** `harvest` is a world that scores by points, such as Orchard: the rows show the harvest, and its runs are always open. */
export function Leaderboard({ config, worldId, lobby, record, harvest = false }: { config: AppConfig; worldId: string; lobby: string; record: string; harvest?: boolean }) {
  const [tiers, setTiers] = useState<TierRow[] | null>(null);
  const [tierId, setTierId] = useState("");
  const [rows, setRows] = useState<BoardRow[] | null>(null);
  const [mode, setMode] = useState(true);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState("");
  const selected = tiers?.some((row) => row.id === tierId) ? tierId : tiers?.[0]?.id ?? "";
  const tierRow = tiers?.find((item) => item.id === selected);
  // An open world's record keeps only open runs, so there is no clue mode to choose.
  const open = harvest || (tierRow ? isOpenTier(tierRow) : false);
  const locked = !open && tierRow?.splitLocked === true;
  const split = !open && (locked || mode);
  const floors = tierRow?.floors ?? 0;

  useEffect(() => {
    const controller = new AbortController();
    setTiers(null);
    setError("");
    void readTiers(config, lobby, controller.signal).then((next) => {
      if (!controller.signal.aborted) setTiers(next);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "The board could not be read.");
    });
    return () => controller.abort();
  }, [config, lobby]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    setRows(null);
    setError("");
    void readBoard(config, record, selected, split, offset, controller.signal).then((next) => {
      if (!controller.signal.aborted) setRows(next);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "The board could not be read.");
    });
    return () => controller.abort();
  }, [config, record, selected, split, offset]);

  return (
    <section className="board" id="board" aria-label={harvest ? "Best harvests" : "Fastest crews"}>
      <div className="shelf-head"><span className="eyebrow">{harvest ? "Best harvests" : "Fastest crews"}</span></div>
      {tiers && tiers.length > 0 && (
        <div className="segmented" role="tablist" aria-label="Tier">
          {tiers.map((item) => (
            <button key={item.id} type="button" role="tab" aria-selected={item.id === selected} onClick={() => { setTierId(item.id); setOffset(0); }}>{label(item.id)}</button>
          ))}
        </div>
      )}
      {!open && !locked && tiers && <label className="field">Clue mode
        <select value={mode ? "split" : "open"} onChange={(event) => { setMode(event.target.value === "split"); setOffset(0); }}>
          <option value="split">Split</option><option value="open">Open</option>
        </select>
      </label>}
      {locked && <p>Split clues required</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
      {!error && rows === null ? (
        <div className="run-list" aria-busy="true">
          <div className="skeleton" />
          <div className="skeleton" />
          <p className="chain-status"><span className="chain-dot" />Reading the board…</p>
        </div>
      ) : !error && rows?.length === 0 ? (
        <p className="board-empty">{harvest ? "No pair has brought in a harvest on this tier yet. Be the first." : "No crew has finished this tier yet. Be the first."}</p>
      ) : !error && rows && (
        <ol className="board-list">
          {rows.map((row) => (
            <li key={`${row.lobby} ${row.runId}`}>
              <span className="board-rank">{row.rank}</span>
              <span className="board-seats">
                <span className="board-seat">
                  <b>Player A</b>
                  <abbr className="mono" title={row.seats.a}>{shortAddress(row.seats.a)}</abbr>
                </span>
                <span className="board-seat">
                  <b>Player B</b>
                  <abbr className="mono" title={row.seats.b}>{shortAddress(row.seats.b)}</abbr>
                </span>
              </span>
              {harvest ? (
                <span className="board-facts">
                  <span>Harvest {row.points}</span>
                  <span>{row.elapsed} blocks</span>
                </span>
              ) : (
                <span className="board-facts">
                  <span>{floors > 0 ? `${row.banked} of ${floors} floors` : `${row.banked} floors`}</span>
                  <span>Score {row.score}</span>
                  <span>{row.elapsed} blocks</span>
                </span>
              )}
              {row.lobby === lobby
                ? <a href={`/w/${worldId}/run/${row.runId}`}>Run {row.runId.padStart(3, "0")}</a>
                : <span title={row.lobby}>Earlier Lobby · run {row.runId.padStart(3, "0")}</span>}
            </li>
          ))}
        </ol>
      )}
      {(offset > 0 || (rows?.length === 20 && offset < 80)) && <div className="action-buttons">
        <button className="quiet-button" disabled={offset === 0 || rows === null} onClick={() => setOffset(offset - 20)}>Previous scores</button>
        <button className="quiet-button" disabled={rows?.length !== 20 || offset >= 80} onClick={() => setOffset(offset + 20)}>Next scores</button>
      </div>}
      <p className="board-note">{harvest
        ? "Casual top 100. Each wallet pair’s best harvest counts per tier. A bigger harvest comes first, then fewer blocks, then the earlier result."
        : "Casual top 100. Each wallet pair’s best result counts per tier and clue mode. More floors come first, then lower score, then the earlier result. A bank can improve your standing."}</p>
    </section>
  );
}

function label(id: string): string {
  return id.charAt(0).toUpperCase() + id.slice(1);
}
