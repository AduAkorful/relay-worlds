import { readReplay, type Clue } from "../chain/clue";
import { replayLead } from "../chain/progress";
import { ClueArt } from "../worlds/context";

export function ClueView({ clue, prose }: { clue: Clue; prose: string }) {
  const notes = prose.split(/\n\n+/).map((part) => part.trim()).filter(Boolean);
  return (
    <div className="clue-view">
      <ClueArt colors={clue.sequence} />
      {clue.legend.length > 0 && (
        <p className="chain-text">{clue.legend.map((item) => `${item.letter} ${item.color}`).join(" · ")}</p>
      )}
      {clue.order.length > 0 && (
        <div className="order-card">
          <span className="eyebrow">The order</span>
          <div className="order-plates">
            {clue.order.map((value, index) => <span key={`${value}-${index}`} className="order-plate">{value}</span>)}
          </div>
        </div>
      )}
      {notes.map((note) => <p key={note} className="room-line">{note}</p>)}
    </div>
  );
}

export function ReplayText({ text }: { text: string }) {
  const shown = text ? readReplay(text) : null;
  if (shown) return <ClueView clue={shown.clue} prose={shown.prose} />;
  if (!text) return <p className="room-line">Reading this floor…</p>;
  const unplayed = replayLead(text) === "clear";
  const parts = text.split(/\n\n+/).map((part) => part.trim()).filter(Boolean);
  const lines = unplayed ? parts.slice(1) : parts;
  return (
    <div className="replay-note">
      {unplayed && <p className="replay-lead">This floor was not played.</p>}
      {lines.map((part, index) => (
        <p key={part} className={!unplayed && index === 0 ? "replay-lead" : "room-line"}>{part}</p>
      ))}
    </div>
  );
}
