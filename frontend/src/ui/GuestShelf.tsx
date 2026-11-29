import { presentationFor } from "../worlds/registry";
import { useEffect, useState } from "react";
import { readGuestRooms, type GuestRoom } from "../chain/directory";
import type { AppConfig } from "../config";
import { packageLink } from "../gno";

export function GuestShelf({ config, worldId, rooms }: { config: AppConfig; worldId: string; rooms: GuestRoom[] | undefined }) {
  const [page, setPage] = useState(0);
  const [next, setNext] = useState<GuestRoom[] | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    if (page === 0) return;
    const controller = new AbortController();
    setProblem("");
    setNext(null);
    void readGuestRooms(config, worldId, AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)]), page * 50)
      .then((rows) => { if (!controller.signal.aborted) setNext(rows); })
      .catch(() => { if (!controller.signal.aborted) setProblem("Guest rooms could not be read."); });
    return () => controller.abort();
  }, [config, worldId, page]);
  const shown = page === 0 ? rooms : next;
  if (page === 0 && !shown?.length) return null;
  return (
    <section className="guest-shelf" aria-label="Rooms built by others">
      <div className="shelf-head"><span className="eyebrow">Rooms built by others</span></div>
      <div className="guest-grid">
        {shown?.map((room) => (
          <article key={room.path} className="guest-card">
            <h3>{room.title}</h3>
            <p>{config.reviewedGuestPaths?.includes(room.path) ? "Reviewed guest room" : "Third-party guest room"}</p>
            <a href={packageLink(config, room.path)} target="_blank" rel="noreferrer">Open on gnoweb ↗</a>
          </article>
        ))}
      </div>
      {problem && <p role="alert">{problem}</p>}
      {!shown && !problem && <p role="status">Reading guest rooms…</p>}
      {(page > 0 || shown?.length === 50) && <div className="action-buttons">
        <button className="quiet-button" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous guests</button>
        <button className="quiet-button" disabled={shown?.length !== 50} onClick={() => setPage(page + 1)}>Next guests</button>
      </div>}
      <p className="shelf-note">{presentationFor(worldId)?.kind === "duel" ? "Guest rooms open once a game\u2019s verdict is recorded, win, lose or draw." : "Guest rooms open after your crew wins."}</p>
    </section>
  );
}
