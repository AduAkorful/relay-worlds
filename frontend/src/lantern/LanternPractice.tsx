import { useEffect, useRef, useState } from "react";
import { actingSeat } from "../chain/rooms";
import { reducedMotion } from "../motion/choreo";
import { cue, effect } from "../sound/sound";
import type { ChronicleItem } from "../ui/GameFrame";
import { useWorld } from "../worlds/context";
import { floorSeed, generateCode, generateOrder, sha256 } from "./generate";
import { floorHint, withPuzzles, type FloorClue } from "./clue";
import { CodeEntry, SwitchEntry } from "./FloorEntry";
import { FloorDoor } from "./FloorDoor";
import { LanternTable, type Rung } from "./LanternTable";

// A Gentle practice run on one screen: the same generator the realms use, from a random
// practice seed, three floors with the seats swapping each floor. Nothing is signed or sent.
const SALT = "relay-worlds-practice";
const LETTERS = [4, 4, 5];
const SWITCHES = [4, 4, 4];
const HINTS = 3;
const SOLVE_MS = 1000;
const CLEAR_MS = 1700;
const seatName = { a: "Player A", b: "Player B" } as const;

type Room = "code" | "sequence";
type Moment = { kind: "solve"; word: string } | { kind: "clear"; floor: number } | null;

async function clueFor(run: number, floor: number): Promise<FloorClue> {
  const seed = await floorSeed(SALT, run, floor);
  const key = await sha256(new TextEncoder().encode(`${SALT}-${run}-${floor}`));
  const code = await generateCode(seed, key, LETTERS[floor - 1]!);
  const order = await generateOrder(seed, code.word, SWITCHES[floor - 1]!);
  const clue = { word: code.word, sequence: code.sequence, legend: code.letters.map((letter, i) => ({ letter, color: code.colors[i] ?? "" })), order };
  return withPuzzles(clue, seed, "gentle", floor);
}

export function LanternPractice() {
  const { Finale } = useWorld();
  const [run, setRun] = useState(() => 1 + Math.floor(Math.random() * 1_000_000));
  const [floor, setFloor] = useState(1);
  const [room, setRoom] = useState<Room>("code");
  const [clue, setClue] = useState<FloorClue | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<"a" | "b">("a");
  const [word, setWord] = useState("");
  const [chosen, setChosen] = useState<number[]>([]);
  const [blink, setBlink] = useState(false);
  const [misses, setMisses] = useState(0);
  const [hints, setHints] = useState(0);
  const [hintLevel, setHintLevel] = useState(0);
  const [done, setDone] = useState(false);
  const [moment, setMoment] = useState<Moment>(null);
  const [log, setLog] = useState<ChronicleItem[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  useEffect(() => {
    let live = true;
    setClue(null);
    clueFor(run, floor).then((next) => { if (live) setClue(next); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [run, floor]);

  const actor = actingSeat(floor, room);
  const codeActor = actingSeat(floor, "code");
  useEffect(() => { setView(actor); }, [actor]);

  function note(text: string) {
    setLog((items) => [{ key: `${Date.now()}-${items.length}`, text }, ...items].slice(0, 12));
  }

  function nextRoom() {
    setMoment(null);
    setBlink(false);
    setWord("");
    setChosen([]);
    setHintLevel(0);
    if (room === "code") { setRoom("sequence"); return; }
    if (floor === LETTERS.length) { setDone(true); return; }
    setFloor(floor + 1);
    setRoom("code");
  }

  function check() {
    if (!clue || moment) return;
    const right = room === "code" ? word === clue.word : chosen.join(" ") === clue.order.join(" ");
    if (right) {
      // The same sounds a run plays when the chain shows the move.
      if (room === "code") { effect("kindle"); cue("lit"); } else { effect("floor-door"); cue(floor === LETTERS.length ? "win" : "handoff"); }
      note(room === "code" ? `Floor ${floor}: ${seatName[actor]} sent ${word}. The lantern took it, and the switch room woke.` : `Floor ${floor}: the levers held. The floor's door opened.`);
      if (reducedMotion()) { nextRoom(); return; }
      setMoment(room === "code" ? { kind: "solve", word } : { kind: "clear", floor });
      timer.current = setTimeout(nextRoom, room === "code" ? SOLVE_MS : CLEAR_MS);
      return;
    }
    note(room === "code" ? `Floor ${floor}: ${word} was not the code. The light blinked.` : `Floor ${floor}: the levers slipped back. Wrong order.`);
    cue("miss");
    if (room === "sequence") effect("slip");
    effect("gutter");
    setMisses(misses + 1);
    setBlink(true);
    if (room === "sequence") setChosen([]);
  }

  function again() {
    if (timer.current) clearTimeout(timer.current);
    setRun(1 + Math.floor(Math.random() * 1_000_000));
    setFloor(1);
    setRoom("code");
    setMisses(0);
    setHints(0);
    setHintLevel(0);
    setWord("");
    setChosen([]);
    setBlink(false);
    setDone(false);
    setMoment(null);
    setLog([]);
  }

  if (failed) return <p role="alert">This browser could not make a practice floor.</p>;

  const ladder: Rung[] = LETTERS.map((_, index) => {
    const n = index + 1;
    const cleared = done || n < floor || (moment?.kind === "clear" && moment.floor === n);
    return { n, state: cleared ? "cleared" : n === floor ? "current" : "ahead" };
  });
  const solving = moment?.kind === "solve";
  const clearing = moment?.kind === "clear";
  const shown = done ? "done" : room;

  const status = done
    ? { title: "The vault would open now.", note: "In a run, the chain records every handoff and ranks the finish.", tone: "good" as const }
    : clearing ? { title: `Floor ${floor} cleared.`, note: floor === LETTERS.length ? "The vault is next." : `Floor ${floor + 1} is below. The seats swap.`, tone: "good" as const }
      : solving ? { title: "The code is right.", note: "The switch room wakes.", tone: "good" as const }
        : { title: `${seatName[actor]} ${room === "code" ? "types the code" : "throws the levers"}`, note: view === actor ? "This is their screen." : `This is ${seatName[view]}'s screen. Work out the answer from the ledger, then switch.` };

  let stage;
  if (done) {
    stage = (
      <div className="practice-done">
        <Finale open seed={String(run)} />
        <p role="status">You cleared {LETTERS.length} floors with {misses === 0 ? "no misses" : `${misses} ${misses === 1 ? "miss" : "misses"}`} and {hints === 0 ? "no hints" : `${hints} ${hints === 1 ? "hint" : "hints"}`}.</p>
        <div className="lantern-stage-actions"><button className="flame-button" type="button" onClick={again}>Practise again</button></div>
      </div>
    );
  } else if (clearing) {
    stage = <FloorDoor floor={floor} last={floor === LETTERS.length} />;
  } else if (!clue) {
    stage = <p className="chain-status" role="status"><span className="chain-dot" />Making the floor…</p>;
  } else {
    stage = (
      <>
        {room === "code" ? (
          <CodeEntry clue={clue} seat={view} actor={actor} split word={solving ? moment.word : word} blink={blink} locked={solving} flare={solving} hintLevel={hintLevel}
            onChange={(next) => { setWord(next); setBlink(false); }} />
        ) : (
          <SwitchEntry clue={clue} count={SWITCHES[floor - 1]!} seat={view} codeActor={codeActor} actor={actor} split chosen={chosen} blink={blink}
            onToggle={(value) => { setBlink(false); setChosen((current) => current.includes(value) ? current.filter((item) => item !== value) : [...current, value]); }} />
        )}
        {blink && (
          <p className="reject-note" role="alert">
            <span className="reject-aside">The light blinked.</span>
            <b>{room === "code" ? "That code is incorrect." : "That switch order is incorrect."}</b>
            <span>In a run, that miss is recorded. Change it and try again.</span>
          </p>
        )}
        {hintLevel > 0 && <p className="hint-line" role="status">Hint: {floorHint(clue, room, hintLevel)}</p>}
        {view !== actor && <p className="half-note">{seatName[actor]} makes this move. Switch to their screen when you've worked out the answer.</p>}
        {view === actor && !solving && (
          <div className="lantern-stage-actions">
            <button className="flame-button" type="button"
              disabled={room === "code" ? word.length !== clue.word.length : chosen.length !== SWITCHES[floor - 1]}
              onClick={check}>{room === "code" ? "Check the code" : "Check the levers"}</button>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="lantern-practice">
      <LanternTable
        viewer={view}
        names={{ a: seatName.a, b: seatName.b }}
        room={shown}
        actor={done || moment ? null : actor}
        codeActor={codeActor}
        floor={floor}
        floors={LETTERS.length}
        ladder={ladder}
        triesLeft={null}
        triesMax={0}
        hintsUsed={hintLevel}
        hintsMax={HINTS}
        status={status}
        stageKey={done ? "done" : clearing ? `door-${floor}` : `${floor}-${room}`}
        stage={stage}
        panelTop={!done && (
          <section className="game-box" aria-label="Whose screen">
            <h3>Whose screen</h3>
            <div className="segmented" role="tablist" aria-label="Whose screen">
              {(["a", "b"] as const).map((seat) => (
                <button key={seat} type="button" role="tab" aria-selected={view === seat} onClick={() => setView(seat)}>
                  {seatName[seat]}{seat === actor ? " · acts" : ""}
                </button>
              ))}
            </div>
          </section>
        )}
        actions={!done && clue && view === actor && !moment && (
          <button className="quiet-button" type="button" disabled={hintLevel >= HINTS}
            onClick={() => { setHintLevel(hintLevel + 1); setHints(hints + 1); note(`Floor ${floor}: a hint was taken.`); }}>
            {hintLevel >= HINTS ? "No hints left in this room" : "Take a hint"}
          </button>
        )}
        chronicle={log}
      />
    </div>
  );
}
