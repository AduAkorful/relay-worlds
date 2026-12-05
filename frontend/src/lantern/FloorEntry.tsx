import { useState } from "react";
import type { Clue } from "../chain/clue";
import { swatchColor } from "../colors";
import { ClueArt } from "../worlds/context";
import { touch } from "../sound/sound";
import { PALETTE } from "./generate";
import { CLUE_VERSION, instructionText, noteText, struckBy, type Etching, type FloorClue, type LampsPuzzle, type Lever, type LeversPuzzle, type Note } from "./clue";

const ORDINAL = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th"];

/** A colour name's display swatch: the generator's own palette first, then CSS. */
function swatch(name: string): string {
  return PALETTE.find((item) => item.name === name)?.hex ?? swatchColor(name) ?? "transparent";
}

/**
 * The room controls for one floor. The run page, practice and the how-to-play sample all use them,
 * so practice teaches the same screens a pair plays. Each seat sees only its half when split:
 * the seat that acts sees the room and describes it, the other holds the ledger and works it out.
 */
export function CodeEntry({ clue, seat, actor, split, word, blink, onChange, locked = false, flare = false, hintLevel = 0 }: {
  clue: FloorClue; seat: "a" | "b"; actor: "a" | "b"; split: boolean; word: string; blink: boolean; onChange: (value: string) => void;
  locked?: boolean; flare?: boolean; hintLevel?: number;
}) {
  const showLamps = !split || seat === actor;
  const showLedger = !split || seat !== actor;
  const puzzle = clue.lamps;
  return (
    <div className="lantern-room">
      {showLamps && split && <p className="half-note">{puzzle ? "Your partner holds the ledger. Answer their questions about the lamps, then type the signal they name." : "Your partner has the ledger. Read them the colours, in order."}</p>}
      {showLamps && <ClueArt colors={puzzle ? puzzle.lamps.map((colour) => colour ?? "dark") : clue.sequence} flare={flare} />}
      {showLedger && (
        <>
          {split && <p className="half-note">{puzzle ? "Your partner sees the lamps. Ask them about the colours, and find the one signal that fits." : "Your partner has the lamps. When they read you a colour, tell them its letter."}</p>}
          {puzzle ? <SignalLedger key={puzzle.signals.join()} puzzle={puzzle} struck={struckBy(puzzle, hintLevel)} /> : <Ledger legend={clue.legend} />}
        </>
      )}
      {seat === actor && (
        <label className={`word-entry${blink ? " is-rejected" : ""}${locked ? " is-locked" : ""}`}>
          <small>{locked ? "The code is right." : puzzle ? "Type tonight's signal, a letter for each lamp." : "Type the code, a letter for each lamp."}</small>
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

/**
 * The ledger for the lamps room: the rules, tonight's possible signals and the keeper's notes.
 * A signal can be struck out by hand while working; a hint strikes some for good.
 */
/** Both browsers draw the ledger, so partners on different builds can compare this if their halves disagree. */
function Edition() {
  return <span className="ledger-edition">Ledger edition {CLUE_VERSION}</span>;
}

export function SignalLedger({ puzzle, struck = [] }: { puzzle: LampsPuzzle; struck?: string[] }) {
  const [crossed, setCrossed] = useState<string[]>([]);
  return (
    <div className="ledger signal-ledger" role="group" aria-label="The keeper's ledger">
      <span className="ledger-head">The keeper's ledger</span>
      <ul className="ledger-rules">
        <li>Each colour stands for one letter, the same every time it shows.</li>
        <li>Two colours never stand for the same letter.</li>
        <li>A dark lamp could be any letter.</li>
        <li>Exactly one signal fits the lamps and the notes.</li>
      </ul>
      <span className="ledger-sub">Tonight's signals</span>
      <ul className="ledger-signals" style={{ ["--chars" as string]: puzzle.signals[0]?.length ?? 5 }}>
        {puzzle.signals.map((signal) => {
          const byHint = struck.includes(signal);
          const out = byHint || crossed.includes(signal);
          return (
            <li key={signal}>
              <button type="button" className={`ledger-signal${out ? " is-struck" : ""}${byHint ? " is-hinted" : ""}`} aria-pressed={out} disabled={byHint}
                aria-label={byHint ? `${signal}, struck out by a hint` : out ? `${signal}, struck out` : signal}
                onClick={() => setCrossed((list) => list.includes(signal) ? list.filter((w) => w !== signal) : [...list, signal])}>{signal}</button>
            </li>
          );
        })}
      </ul>
      <span className="ledger-sub">The keeper's notes</span>
      <ol className="ledger-notes">
        {puzzle.notes.map((note) => (
          <li key={noteText(note)}>
            <NoteSwatches note={note} />
            <span>{noteText(note)}</span>
          </li>
        ))}
      </ol>
      <small className="ledger-hint">Tap a signal to strike it out.<Edition /></small>
    </div>
  );
}

function NoteSwatches({ note }: { note: Note }) {
  const colours = note.kind === "before" || note.kind === "after" ? [note.colour, note.other] : [note.colour];
  return (
    <span className="note-swatches" aria-hidden="true">
      {colours.map((colour) => <i key={colour} style={{ ["--glass" as string]: swatch(colour) }} />)}
    </span>
  );
}

/** Player B's half of a v1 code floor: each colour beside its letter, set like an entry in a ledger. */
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
  clue: FloorClue; count: number; seat: "a" | "b"; codeActor: "a" | "b"; actor: "a" | "b"; split: boolean; chosen: number[]; blink: boolean; onToggle: (value: number) => void;
  locked?: boolean;
}) {
  const showOrder = !split || seat === codeActor;
  const puzzle = clue.levers;
  return (
    <div className="lantern-room">
      {showOrder && puzzle && (
        <>
          {split && seat !== actor && <p className="half-note">Your partner sees the levers. Ask them what each lever looks like and where it stands, and work out the order.</p>}
          <KeeperInstructions key={puzzle.instructions.map(instructionText).join()} puzzle={puzzle} />
        </>
      )}
      {showOrder && !puzzle && clue.order.length > 0 && <OrderLamps order={clue.order} split={split} />}
      {split && seat === actor && <p className="half-note">{puzzle ? "Your partner holds the keeper's instructions. Tell them what each lever looks like, then throw them in the order you work out together." : "Your partner has the order. Ask them for it, then throw the levers in that order."}</p>}
      {seat === actor && (
        <Levers count={count} levers={puzzle?.levers} chosen={chosen} blink={blink} locked={locked} onToggle={onToggle} />
      )}
    </div>
  );
}

/** The ledger for the levers room: the keeper's instructions, each one ticked off by hand once used. */
export function KeeperInstructions({ puzzle }: { puzzle: LeversPuzzle }) {
  const [ticked, setTicked] = useState<number[]>([]);
  return (
    <div className="ledger keeper-orders" role="group" aria-label="The keeper's instructions">
      <span className="ledger-head">The keeper's instructions</span>
      <p className="ledger-rules-line">Exactly one order fits them all. "Before", "right after", "first" and "third" are about the order you throw. "Next to" and "end" are about places in the row.</p>
      <ol className="ledger-orders">
        {puzzle.instructions.map((ins, index) => {
          const on = ticked.includes(index);
          return (
            <li key={index}>
              <button type="button" className={`ledger-order${on ? " is-ticked" : ""}`} aria-pressed={on}
                onClick={() => setTicked((list) => list.includes(index) ? list.filter((i) => i !== index) : [...list, index])}>
                <span className="ledger-tick" aria-hidden="true" />
                <span>{instructionText(ins)}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <small className="ledger-hint">Tap an instruction to tick it off.<Edition /></small>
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

const ETCH_PATH: Record<Etching, string> = {
  moth: "M0 -2 c-6 -10 -16 -8 -14 2 c2 8 10 6 14 0 c4 6 12 8 14 0 c2 -10 -8 -12 -14 -2 M0 -6 v14",
  star: "M0 -11 L3 -3 L11 -3 L5 2 L7 10 L0 5 L-7 10 L-5 2 L-11 -3 L-3 -3 Z",
  key: "M-9 0 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0 M1 0 h11 M8 0 v5 M11 0 v4",
  moon: "M4 -10 a10 10 0 1 0 0 20 a8 8 0 1 1 0 -20 z",
};

/**
 * Brass levers. A thrown lever shows its place in the order on its own plate. On a puzzle floor
 * each has an enamel roundel and a knob in its colour, named under it, and maybe an etching.
 */
export function Levers({ count, levers, chosen, blink, locked, onToggle }: {
  count: number; levers?: Lever[]; chosen: number[]; blink: boolean; locked: boolean; onToggle: (value: number) => void;
}) {
  return (
    <div className={`lever-bank${levers ? " has-enamel" : ""}${blink ? " is-missed" : ""}${locked ? " is-locked" : ""}`} role="group" aria-label="The levers">
      {Array.from({ length: count }, (_, index) => index + 1).map((value) => {
        const place = chosen.indexOf(value);
        const on = place >= 0;
        const lever = levers?.[value - 1];
        const looks = lever ? `, ${lever.colour}${lever.etch ? `, etched with a ${lever.etch}` : ""}` : "";
        return (
          <button key={value} type="button" className={`lever${on ? " is-on" : ""}`} aria-pressed={on} disabled={locked}
            style={lever ? { ["--c" as string]: swatch(lever.colour) } : undefined}
            aria-label={on ? `Lever ${value}${looks}, thrown ${ORDINAL[place] ?? place + 1}` : `Lever ${value}${looks}`}
            onClick={() => { touch(on ? "lever-back" : "lever"); onToggle(value); }}>
            <span className="lever-plate" aria-hidden="true">
              <span className="lever-lamp" />
              <span className="lever-slot" />
              <span className="lever-arm"><span className="lever-knob" /></span>
              <span className="lever-pivot" />
              {lever && (
                <span className="lever-enamel">
                  {lever.etch && (
                    <svg viewBox="-14 -14 28 28">
                      <path d={ETCH_PATH[lever.etch]} fill={lever.etch === "key" ? "none" : "rgb(20 12 4 / .8)"} stroke="rgb(20 12 4 / .85)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
                    </svg>
                  )}
                </span>
              )}
            </span>
            <span className="lever-number">{value}</span>
            {lever && <span className="lever-name" aria-hidden="true">{lever.colour}{lever.etch && <><br />{lever.etch}</>}</span>}
            <span className="lever-order" aria-hidden="true">{on ? ORDINAL[place] ?? place + 1 : ""}</span>
          </button>
        );
      })}
    </div>
  );
}
