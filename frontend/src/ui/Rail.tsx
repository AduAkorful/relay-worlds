import { PlayerName } from "./PlayerName";
import type { Seat } from "./Chrome";
import { Baton, useWorld } from "../worlds/context";
import type { BatonState, RoomType } from "../worlds/types";

export type RoomKey = RoomType;
export type Holder = "a" | "b" | "both" | null;
export type ProofEntry = { roomKey: string; href: string };

type Props = {
  seat: Seat;
  current: RoomKey | "complete";
  holder: Holder;
  flame?: BatonState;
  inFlight?: boolean;
  seed: string;
  log?: ProofEntry[];
  players: { a: string; b: string };
  note?: string;
  floorLine?: string;
  /** The run ended in the current room. Its node is marked, not lit. */
  ended?: boolean;
};

export function Rail({ seat, current, holder, flame, inFlight = false, seed, log, players, note, floorLine, ended = false }: Props) {
  const { rooms } = useWorld();
  const currentIndex = current === "complete" ? rooms.length : rooms.findIndex((room) => room.type === current);
  const progress = Math.min(Math.max(currentIndex, 0), rooms.length - 1) / (rooms.length - 1);
  const items = rooms.map((room, index) => ({
    key: room.key,
    title: room.title,
    who: room.who,
    done: index < currentIndex,
    active: index === currentIndex,
    href: log?.find((entry) => entry.roomKey === room.key)?.href,
  }));

  return (
    <aside className="rail" aria-label={seat === "spectator" ? "The crew and the relay" : "Your crew and the relay"}>
      <div className="crew">
        <span className="eyebrow">{seat === "spectator" ? "The crew" : "Your crew"}</span>
        <SeatCard role="a" seat={seat} holder={holder} flame={flame} inFlight={inFlight} seed={seed} address={players.a} />
        <SeatCard role="b" seat={seat} holder={holder} flame={flame} inFlight={inFlight} seed={seed} address={players.b} vacant={!players.b && !!players.a} />
        {note && <p className="rail-note">{note}</p>}
      </div>
      <div className="track-wrap">
        <span className="eyebrow">The relay</span>
        {floorLine ? <p className="rail-floor">{floorLine}</p> : null}
        <ol className="track" style={{ ["--progress" as string]: progress, ["--steps" as string]: items.length }}>
          {items.map((room, index) => (
            <li key={room.key} className={`track-room ${room.done ? "is-done" : ""} ${room.active ? (ended ? "is-ended" : "is-active") : ""}`} aria-current={room.active ? "step" : undefined}>
              <span className="track-node" data-anchor={`node-${index}`}>
                {room.done ? <SealGlyph /> : room.active && ended ? <span className="track-end" aria-hidden="true">×</span> : room.active && !inFlight ? <Baton seed={seed} size={13} state="yours" /> : null}
              </span>
              <span className="track-text">
                <b>{room.title}</b>
                <small>
                  {room.done && room.href
                    ? <a href={room.href} className="proof-link"><span className="proof-long">Sealed on-chain ↗</span><span className="proof-short" aria-hidden="true">↗</span></a>
                    : room.done
                      ? "Sealed on-chain"
                      : room.active ? (ended ? "Ended here" : "Now") : room.who}
                </small>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </aside>
  );
}

function SeatCard({ role, seat, holder, flame, inFlight, seed, address, vacant = false }: { role: "a" | "b"; seat: Seat; holder: Holder; flame?: BatonState; inFlight: boolean; seed: string; address: string; vacant?: boolean }) {
  const { batonNoun } = useWorld();
  const holds = !inFlight && (holder === role || holder === "both");
  const isYou = seat === role;
  const flameState: BatonState = flame ?? (isYou ? "yours" : "partner");
  return (
    <div className={`seat-card ${holds ? "holds" : ""} ${isYou ? "is-you" : ""}`} data-anchor={`seat-${role}`}>
      <span className="seat-avatar" aria-hidden="true">{role.toUpperCase()}</span>
      <span className="seat-text">
        <small>Player {role.toUpperCase()}{isYou ? " · you" : ""}</small>
        <span className="seat-name">{address ? <PlayerName address={address} /> : vacant ? "Open seat" : "…"}</span>
        {holds && <em>{isYou ? (holder === "both" ? "Can act" : "Your turn") : holder === "both" ? "Can act" : `Has the ${batonNoun}`}</em>}
      </span>
      <span className="seat-flame" data-anchor={`flame-${role}`}>{holds && <Baton seed={seed} size={18} state={flameState} />}</span>
    </div>
  );
}

export function SealGlyph() {
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" className="seal-glyph">
      <circle cx="10" cy="10" r="8.5" fill="none" stroke="var(--sealed)" strokeWidth="1.4" strokeDasharray="2 1.6" />
      <path d="M6.2 10.3l2.5 2.4 5-5.2" fill="none" stroke="var(--sealed)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
