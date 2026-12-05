import type { Clue } from "../chain/clue";
import { swatchColor } from "../colors";
import { ClueArt } from "../worlds/context";
import { touch } from "../sound/sound";
import { PALETTE } from "./generate";

const ORDINAL = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th"];

/** A colour name's display swatch: the generator's own palette first, then CSS. */
function swatch(name: string): string {
  return PALETTE.find((item) => item.name === name)?.hex ?? swatchColor(name) ?? "transparent";
}

/**
 * The room controls for one floor. The run page, practice and the how-to-play sample all use them,
 * so practice teaches the same screens a pair plays. Each seat sees only its half when split.
 */
export function CodeEntry({ clue, seat, actor, split, word, blink, onChange, locked = false, flare = false }: {
  clue: Clue; seat: "a" | "b"; actor: "a" | "b"; split: boolean; word: string; blink: boolean; onChange: (value: string) => void;
  locked?: boolean; flare?: boolean;
}) {
  const showWord = !split || seat === actor;
  const showLegend = !split || seat !== actor;
  return (
    <div className="lantern-room">
      {showWord && split && <p className="half-note">Your partner has the ledger. Read them the colours, in order.</p>}
      {showWord && <ClueArt colors={clue.sequence} flare={flare} />}
      {showLegend && (
        <>
          {split && <p className="half-note">Your partner has the lamps. When they read you a colour, tell them its letter.</p>}
          <Ledger legend={clue.legend} />
        </>
      )}
      {seat === actor && (
        <label className={`word-entry${blink ? " is-rejected" : ""}${locked ? " is-locked" : ""}`}>
          <small>{locked ? "The code is right." : "Type the code, a letter for each lamp."}</small>
          <span className="slots">
            {clue.word.split("").map((_, index) => (
              <span key={index} className={`slot ${word[index] ? "is-filled" : ""} ${index === word.length && !locked ? "is-next" : ""}`} style={{ ["--i" as string]: index }}>{word[index] ?? ""}</span>
            ))}
          </span>
          <input className="slots-input" aria-label="The code" value={word} maxLength={clue.word.length} readOnly={locked} onChange={(event) => { touch("tile"); onChange(event.target.value.toUpperCase().replace(/[^A-Z]/g, "")); }} />
        </label>
      )}
    </div>
  );
}

/** Player B's half of a code floor: each colour beside its letter, set like an entry in a ledger. */
export function Ledger({ legend }: { legend: Clue["legend"] }) {
  return (
    <div className="ledger" role="group" aria-label="The keeper's ledger">
      <span className="ledger-head">The keeper's ledger</span>
      <ol className={`ledger-rows${legend.length > 5 ? " is-two" : ""}`}>
        {legend.map((item, index) => (
          <li key={`${item.letter}-${index}`}>
            <i style={{ ["--glass" as string]: swatch(item.color) }} aria-hidden="true" />
            <span className="ledger-colour">{item.color}</span>
            <span className="ledger-dots" aria-hidden="true" />
            <b aria-label={`is ${item.letter}`}>{item.letter}</b>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function SwitchEntry({ clue, count, seat, codeActor, actor, split, chosen, blink, onToggle, locked = false }: {
  clue: Clue; count: number; seat: "a" | "b"; codeActor: "a" | "b"; actor: "a" | "b"; split: boolean; chosen: number[]; blink: boolean; onToggle: (value: number) => void;
  locked?: boolean;
}) {
  const showOrder = !split || seat === codeActor;
  return (
    <div className="lantern-room">
      {showOrder && clue.order.length > 0 && <OrderLamps order={clue.order} split={split} />}
      {split && seat === actor && <p className="half-note">Your partner has the order. Ask them for it, then throw the levers in that order.</p>}
      {seat === actor && (
        <Levers count={count} chosen={chosen} blink={blink} locked={locked} onToggle={onToggle} />
      )}
    </div>
  );
}

/** The order, as a row of numbered lamps that light one after another. */
export function OrderLamps({ order, split }: { order: number[]; split: boolean }) {
  return (
    <div className="order-card">
      <span className="eyebrow">The order</span>
      <ol className="order-lamps" aria-label={`The order: ${order.join(", ")}`}>
        {order.map((value, index) => (
          <li key={`${value}-${index}`} className="order-lamp" style={{ ["--i" as string]: index }}>
            <i aria-hidden="true" />
            <b>{value}</b>
            <small>{ORDINAL[index] ?? `${index + 1}th`}</small>
          </li>
        ))}
      </ol>
      {split && <p className="half-note">Read your partner the order. They throw the levers.</p>}
    </div>
  );
}

/** Brass levers. A thrown lever shows its place in the order on its own plate. */
export function Levers({ count, chosen, blink, locked, onToggle }: { count: number; chosen: number[]; blink: boolean; locked: boolean; onToggle: (value: number) => void }) {
  return (
    <div className={`lever-bank${blink ? " is-missed" : ""}${locked ? " is-locked" : ""}`} role="group" aria-label="The levers">
      {Array.from({ length: count }, (_, index) => index + 1).map((value) => {
        const place = chosen.indexOf(value);
        const on = place >= 0;
        return (
          <button key={value} type="button" className={`lever${on ? " is-on" : ""}`} aria-pressed={on} disabled={locked}
            aria-label={on ? `Lever ${value}, thrown ${ORDINAL[place] ?? place + 1}` : `Lever ${value}`}
            onClick={() => { touch(on ? "lever-back" : "lever"); onToggle(value); }}>
            <span className="lever-plate" aria-hidden="true">
              <span className="lever-lamp" />
              <span className="lever-slot" />
              <span className="lever-arm"><span className="lever-knob" /></span>
              <span className="lever-pivot" />
            </span>
            <span className="lever-number">{value}</span>
            <span className="lever-order" aria-hidden="true">{on ? ORDINAL[place] ?? place + 1 : ""}</span>
          </button>
        );
      })}
    </div>
  );
}
