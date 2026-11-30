import { useEffect, useState } from "react";
import type { AppConfig } from "../config";
import { tierName } from "../chain/tiers";
import { readOpenSeats, type SeatRow } from "../chain/seats";
import { PlayerName } from "./PlayerName";

/** Public open seats in one world. Anyone can take one from its invitation page. */
export function OpenSeatsList({ config, worldId, lobby, openWorld }: { config: AppConfig; worldId: string; lobby: string; openWorld: boolean }) {
  const [seats, setSeats] = useState<SeatRow[] | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const read = () => {
      readOpenSeats(config, lobby, AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)]))
        .then((rows) => { if (!controller.signal.aborted) { setSeats(rows); setProblem(""); } })
        .catch(() => { if (!controller.signal.aborted) setProblem("Open seats could not be read."); });
    };
    read();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") read(); }, 20_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [config, lobby]);

  return (
    <section className="open-seats" aria-label="Looking for a partner">
      <div className="shelf-head"><span className="eyebrow">Looking for a partner</span></div>
      {problem && <p role="alert">{problem}</p>}
      {!seats && !problem && <p role="status">Reading open seats…</p>}
      {seats?.length === 0 && <p className="board-empty">No open seats right now. Choose "Anyone" when you start a run, and yours is listed here.</p>}
      {!!seats?.length && (
        <ul className="seat-list">
          {seats.map((seat) => (
            <li key={seat.id}>
              <span className="mono">Run {seat.id}</span>
              {seat.playerA && <span className="seat-host"><PlayerName address={seat.playerA} /></span>}
              <span>{tierName(seat.tier)}{openWorld ? "" : seat.split ? " · Split" : " · Open"}</span>
              <a className="text-link" href={`/w/${worldId}/run/${seat.id}`}>Take seat B →</a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
