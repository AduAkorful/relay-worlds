import { useEffect, useRef, useState, type ReactNode } from "react";
import { Chronicle, GameFrame, GameStatus, PlayerBar, type ChronicleItem } from "../ui/GameFrame";

export type Seat = "a" | "b";
export type LanternRoom = "code" | "sequence" | "finale" | "done" | "ended";
export type Rung = { n: number; state: "cleared" | "banked" | "current" | "failed" | "ahead"; href?: string };

const SEAT_NAME = { a: "Player A", b: "Player B" } as const;

/** What each seat holds in a room. In an open run both see everything, but the roles stay. */
export function holds(room: LanternRoom, seat: Seat, codeActor: Seat): string {
  if (room === "code") return seat === codeActor ? "The lamps" : "The ledger";
  if (room === "sequence") return seat === codeActor ? "The instructions" : "The levers";
  return "";
}

function roleLine(room: LanternRoom, seat: Seat, codeActor: Seat): string {
  if (room === "code") return seat === codeActor ? "describes the lamps, types the signal" : "holds the ledger";
  if (room === "sequence") return seat === codeActor ? "holds the instructions" : "throws the levers";
  return "";
}

/**
 * One Lantern floor in the shared game frame: the room on the stage between the two players'
 * bars, and the descent, tries and hints in the side panel. Practice and the run page both use it.
 */
export function LanternTable({ viewer, names, room, actor, codeActor, floor, floors, ladder, triesLeft, triesMax, hintsUsed, hintsMax, status, stage, stageKey, before, panelTop, actions, panelEnd, chronicle }: {
  viewer: Seat | "";
  names: { a: ReactNode; b: ReactNode };
  room: LanternRoom;
  actor: Seat | null;
  codeActor: Seat;
  floor: number;
  floors: number;
  ladder: Rung[];
  triesLeft: number | null;
  triesMax: number;
  hintsUsed: number;
  hintsMax: number;
  status: { title: ReactNode; note?: ReactNode; tone?: "" | "alert" | "over" | "good" };
  stage: ReactNode;
  /** Changes when the room changes, so the new room slides in. */
  stageKey: string;
  /** Above the frame, such as the session key card. */
  before?: ReactNode;
  panelTop?: ReactNode;
  actions?: ReactNode;
  panelEnd?: ReactNode;
  chronicle: ChronicleItem[];
}) {
  const bottom: Seat = viewer || "a";
  const top: Seat = bottom === "a" ? "b" : "a";
  const playing = room === "code" || room === "sequence";
  const entering = useEntering(stageKey);

  function bar(side: Seat) {
    const turn = playing && actor === side;
    const held = playing ? holds(room, side, codeActor) : "";
    return (
      <PlayerBar
        mark={<span className="lantern-seat">{side.toUpperCase()}</span>}
        name={names[side]}
        role={<>{SEAT_NAME[side]}{playing ? ` · ${roleLine(room, side, codeActor)}` : ""}{viewer === side ? " · you" : ""}</>}
        turn={turn}
        you={viewer === side}
        held={held ? <span className="lantern-held">{held}</span> : null}
        end={turn ? <span className="game-tag">{viewer === side ? "Your move" : "To move"}</span> : null}
      />
    );
  }

  return (
    <GameFrame
      className="lantern-table"
      before={before}
      top={bar(top)}
      bottom={bar(bottom)}
      stage={<div key={stageKey} className={`lantern-stage${entering ? " is-entering" : ""}`}>{stage}</div>}
      panelLabel="The floor"
      panel={<>
        <GameStatus title={status.title} note={status.note} tone={status.tone} />
        {panelTop}
        <section className="game-box" aria-label="The descent">
          <h3>The descent · floor {Math.min(floor, floors)} of {floors}</h3>
          <ol className="lantern-descent">
            {ladder.map((rung) => (
              <li key={rung.n} className={rung.state === "current" ? "is-current" : ""}>
                {rung.href
                  ? <a className={`ladder-pip ${pipClass(rung.state)}`} href={rung.href} aria-current={rung.state === "current" ? "step" : undefined}>{rung.n}</a>
                  : <span className={`ladder-pip ${pipClass(rung.state)}`} aria-current={rung.state === "current" ? "step" : undefined}>{rung.n}</span>}
                <span>{rungLine(rung)}</span>
              </li>
            ))}
          </ol>
        </section>
        {playing && (
          <section className="game-box" aria-label="Tries and hints">
            <Tries left={triesLeft} max={triesMax} />
            {hintsMax > 0 && (
              <p className="lantern-fact">
                <span className="lantern-hints" aria-hidden="true">{Array.from({ length: hintsMax }, (_, index) => <i key={index} className={index < hintsUsed ? "is-used" : ""} />)}</span>
                {" "}{hintsUsed === 0 ? `${hintsMax} ${hintsMax === 1 ? "hint" : "hints"} in this room. Each one costs score.` : `${hintsUsed} of ${hintsMax} hints taken in this room.`}
              </p>
            )}
          </section>
        )}
        {actions && <div className="game-actions">{actions}</div>}
        <Chronicle items={chronicle} />
        {panelEnd}
      </>}
    />
  );
}

function pipClass(state: Rung["state"]): string {
  return state === "cleared" ? "is-cleared" : state === "banked" ? "is-cleared is-banked" : state === "current" ? "is-current" : state === "failed" ? "is-failed" : "";
}

function rungLine(rung: Rung): string {
  switch (rung.state) {
    case "cleared": return `Floor ${rung.n} · cleared`;
    case "banked": return `Floor ${rung.n} · banked`;
    case "current": return `Floor ${rung.n} · here`;
    case "failed": return `Floor ${rung.n} · the light went out`;
    default: return `Floor ${rung.n}`;
  }
}

/** Tries left, as flames. A flame that has just gone out gutters first. */
function Tries({ left, max }: { left: number | null; max: number }) {
  const previous = useRef(left);
  const [going, setGoing] = useState(-1);
  useEffect(() => {
    if (left !== null && previous.current !== null && left < previous.current) {
      setGoing(left);
      const timer = setTimeout(() => setGoing(-1), 950);
      previous.current = left;
      return () => clearTimeout(timer);
    }
    previous.current = left;
    return undefined;
  }, [left]);
  if (left === null || max <= 0) return <p className="lantern-fact">No limit on tries here.</p>;
  return (
    <div className="lantern-fact" aria-label={`${left} ${left === 1 ? "try" : "tries"} left`}>
      <span className="lantern-tries" aria-hidden="true">
        {Array.from({ length: max }, (_, index) => (
          <svg key={index} className={`lantern-try${index >= left ? " is-out" : ""}${index === going ? " is-going" : ""}`} viewBox="0 0 16 24">
            <path d="M8 23c-4 0-6-3-6-6 0-4 4-6 6-11 2 5 6 7 6 11 0 3-2 6-6 6z" />
          </svg>
        ))}
      </span>
      <b>{left}</b> {left === 1 ? "try" : "tries"} left in this room.
    </div>
  );
}

/** True for a moment after the room changes (not on the first draw), so a new room slides in. */
function useEntering(key: string): boolean {
  const first = useRef(key);
  return first.current !== key;
}
