import type { ReactNode } from "react";

/**
 * The frame every world's game screen shares: a stage with a player bar above and below it,
 * and a side panel beside it (under it on a narrow screen). Each world fills the stage with its
 * own board, lantern or hillside, and the bars and panel with its own facts.
 */
export function GameFrame({ className = "", top, bottom, stage, panel, panelLabel, before }: {
  className?: string;
  top?: ReactNode;
  bottom?: ReactNode;
  stage: ReactNode;
  panel: ReactNode;
  panelLabel: string;
  before?: ReactNode;
}) {
  return (
    <div className={`game-frame ${className}`.trim()}>
      {before}
      <div className="game-arena">
        <div className="game-main">
          {top}
          {stage}
          {bottom}
        </div>
        <aside className="game-panel" aria-label={panelLabel}>{panel}</aside>
      </div>
    </div>
  );
}

/** One player's bar: their mark, name and role, what they hold, and a timer or turn tag at the end. */
export function PlayerBar({ mark, markClass = "", name, role, turn = false, winner = false, you = false, held, end, extraClass = "" }: {
  mark: ReactNode;
  markClass?: string;
  name: ReactNode;
  role: ReactNode;
  turn?: boolean;
  winner?: boolean;
  you?: boolean;
  held?: ReactNode;
  end?: ReactNode;
  extraClass?: string;
}) {
  const cls = ["game-bar", turn ? "is-turn" : "", winner ? "is-winner" : "", you ? "is-you" : "", extraClass].filter(Boolean).join(" ");
  return (
    <div className={cls}>
      <span className={`game-bar-mark ${markClass}`.trim()} aria-hidden="true">{mark}</span>
      <span className="game-bar-who">
        <b>{name}</b>
        <small>{role}</small>
      </span>
      <span className="game-bar-held">{held}</span>
      {end}
    </div>
  );
}

/** The panel's first box: whose move it is, in a sentence, and a smaller note under it. */
export function GameStatus({ title, note, tone = "" }: { title: ReactNode; note?: ReactNode; tone?: "" | "alert" | "over" | "good" }) {
  return (
    <div className={`game-status${tone ? ` is-${tone}` : ""}`} role="status">
      <b>{title}</b>
      {note && <small>{note}</small>}
    </div>
  );
}

export type ChronicleItem = { key: string; text: string; voice?: string };

/** The latest happenings, newest first. A spoken line is set as a quote. */
export function Chronicle({ items, limit = 5 }: { items: ChronicleItem[]; limit?: number }) {
  if (items.length === 0) return null;
  return (
    <section className="game-chronicle" aria-label="Chronicle">
      <h3>Chronicle</h3>
      <ul>
        {items.slice(0, limit).map((item) => <li key={item.key} data-voice={item.voice}>{item.voice ? <q>{item.text}</q> : item.text}</li>)}
      </ul>
    </section>
  );
}

/** The card over the stage when a game or run ends. */
export function GameOver({ id, kicker, title, line, children, note }: {
  id: string;
  kicker: string;
  title: ReactNode;
  line?: ReactNode;
  children?: ReactNode;
  note?: ReactNode;
}) {
  return (
    <div className="game-over" role="dialog" aria-labelledby={id}>
      <span className="game-over-kicker">{kicker}</span>
      <h2 id={id}>{title}</h2>
      {line && <p>{line}</p>}
      {children && <div className="game-over-actions">{children}</div>}
      {note && <small>{note}</small>}
    </div>
  );
}
