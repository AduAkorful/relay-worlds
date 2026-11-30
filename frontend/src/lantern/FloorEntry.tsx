import type { Clue } from "../chain/clue";
import { ClueArt } from "../worlds/context";
import { touch } from "../sound/sound";

/**
 * The room controls for one floor. The run page and the how-to-play sample both use them,
 * so the sample teaches the same screens a pair plays. Each seat sees only its half when split.
 */
export function CodeEntry({ clue, seat, actor, split, word, blink, onChange }: {
  clue: Clue; seat: "a" | "b"; actor: "a" | "b"; split: boolean; word: string; blink: boolean; onChange: (value: string) => void;
}) {
  const showWord = !split || seat === actor;
  const showLegend = !split || seat !== actor;
  return (
    <>
      {showWord && split && <p className="half-note">Your partner has the legend. Read them the colours.</p>}
      {showWord && <ClueArt colors={clue.sequence} />}
      {showLegend && (
        <>
          {split && <p className="half-note">Your partner has the colours. Tell them each letter.</p>}
          <p className="chain-text">{clue.legend.map((item) => `${item.letter} ${item.color}`).join(" · ")}</p>
        </>
      )}
      {seat === actor && (
        <label className={`word-entry ${blink ? "is-rejected" : ""}`}>
          <span className="slots">
            {clue.word.split("").map((_, index) => (
              <span key={index} className={`slot ${word[index] ? "is-filled" : ""} ${index === word.length ? "is-next" : ""}`}>{word[index] ?? ""}</span>
            ))}
          </span>
          <input className="slots-input" aria-label="The code" value={word} maxLength={clue.word.length} onChange={(event) => { touch("tile"); onChange(event.target.value.toUpperCase().replace(/[^A-Z]/g, "")); }} />
        </label>
      )}
    </>
  );
}

export function SwitchEntry({ clue, count, seat, codeActor, actor, split, chosen, blink, onToggle }: {
  clue: Clue; count: number; seat: "a" | "b"; codeActor: "a" | "b"; actor: "a" | "b"; split: boolean; chosen: number[]; blink: boolean; onToggle: (value: number) => void;
}) {
  const showOrder = !split || seat === codeActor;
  return (
    <>
      {showOrder && clue.order.length > 0 && (
        <div className="order-card">
          <span className="eyebrow">The order</span>
          <div className="order-plates">{clue.order.map((value, index) => <span key={`${value}-${index}`} className="order-plate">{value}</span>)}</div>
          {split && <p className="half-note">Tell your partner the order. They set the switches.</p>}
        </div>
      )}
      {split && seat === actor && <p className="half-note">Your partner has the order. Ask them for it.</p>}
      {seat === actor && (
        <div>
        <p role="status">Entered order: {chosen.length ? chosen.join(" → ") : "None"}</p>
        <div className={`switch-bank ${blink ? "is-missed" : ""}`}>
          {Array.from({ length: count }, (_, index) => index + 1).map((value) => (
            <button key={value} type="button" className={`switch ${chosen.includes(value) ? "is-on" : ""}`} aria-pressed={chosen.includes(value)} onClick={() => { touch("latch"); onToggle(value); }}>
              <span className="switch-bulb" />
              <span className="switch-label">{value}</span>
            </button>
          ))}
        </div>
        </div>
      )}
    </>
  );
}
