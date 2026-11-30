import { useEffect, useState } from "react";
import type { Clue } from "../chain/clue";
import { actingSeat } from "../chain/rooms";
import { floorSeed, generateCode, generateOrder, hintSentence, sha256 } from "./generate";
import { CodeEntry, SwitchEntry } from "./FloorEntry";

// A Gentle practice run on one screen: the same generator the realms use, from a random
// practice seed, three floors with the seats swapping each floor. Nothing is signed or sent.
const SALT = "relay-worlds-practice";
const LETTERS = [4, 4, 5];
const SWITCHES = [4, 4, 4];
const HINTS = 3;
const seatName = { a: "Player A", b: "Player B" } as const;

type Room = "code" | "sequence";

async function clueFor(run: number, floor: number): Promise<Clue> {
  const seed = await floorSeed(SALT, run, floor);
  const key = await sha256(new TextEncoder().encode(`${SALT}-${run}-${floor}`));
  const code = await generateCode(seed, key, LETTERS[floor - 1]!);
  const order = await generateOrder(seed, code.word, SWITCHES[floor - 1]!);
  return { word: code.word, sequence: code.sequence, legend: code.letters.map((letter, i) => ({ letter, color: code.colors[i] ?? "" })), order };
}

export function LanternPractice() {
  const [run, setRun] = useState(() => 1 + Math.floor(Math.random() * 1_000_000));
  const [floor, setFloor] = useState(1);
  const [room, setRoom] = useState<Room>("code");
  const [clue, setClue] = useState<Clue | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<"a" | "b">("a");
  const [word, setWord] = useState("");
  const [chosen, setChosen] = useState<number[]>([]);
  const [blink, setBlink] = useState(false);
  const [misses, setMisses] = useState(0);
  const [hints, setHints] = useState(0);
  const [hintLevel, setHintLevel] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let live = true;
    setClue(null);
    clueFor(run, floor).then((next) => { if (live) setClue(next); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [run, floor]);

  const actor = actingSeat(floor, room);
  const codeActor = actingSeat(floor, "code");
  useEffect(() => { setView(actor); }, [actor]);

  function nextRoom() {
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
    if (!clue) return;
    const right = room === "code" ? word === clue.word : chosen.join(" ") === clue.order.join(" ");
    if (right) { nextRoom(); return; }
    setMisses(misses + 1);
    setBlink(true);
    if (room === "sequence") setChosen([]);
  }

  function again() {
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
  }

  if (failed) return <p role="alert">This browser could not make a practice floor.</p>;
  if (done) {
    return (
      <div className="practice-done">
        <p role="status"><b>The vault would open now.</b> You cleared {LETTERS.length} floors with {misses === 0 ? "no misses" : `${misses} ${misses === 1 ? "miss" : "misses"}`} and {hints === 0 ? "no hints" : `${hints} ${hints === 1 ? "hint" : "hints"}`}. In a run, the chain records every handoff and ranks the finish.</p>
        <button className="quiet-button" type="button" onClick={again}>Practise again</button>
      </div>
    );
  }
  if (!clue) return <p className="chain-status" role="status"><span className="chain-dot" />Making the floor…</p>;

  return (
    <div className="lantern-practice">
      <p className="room-kicker">Floor {floor} of {LETTERS.length} · {room === "code" ? "The Lantern Signal" : "The switches"} · {seatName[actor]} acts · {misses} {misses === 1 ? "miss" : "misses"}</p>
      <div className="segmented" role="tablist" aria-label="Whose screen">
        {(["a", "b"] as const).map((seat) => (
          <button key={seat} type="button" role="tab" aria-selected={view === seat} onClick={() => setView(seat)}>
            {seatName[seat]}'s screen{seat === actor ? " · acts" : ""}
          </button>
        ))}
      </div>
      {room === "code" ? (
        <CodeEntry clue={clue} seat={view} actor={actor} split word={word} blink={blink} onChange={(next) => { setWord(next); setBlink(false); }} />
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
      {hintLevel > 0 && <p className="hint-line" role="status">Hint: {hintSentence(room, hintLevel, clue.word, clue.order)}</p>}
      {view !== actor && <p className="half-note">{seatName[actor]} makes this move. Switch to their screen when you've read your half.</p>}
      {view === actor && (
        <div className="action-buttons">
          <button className="flame-button" type="button"
            disabled={room === "code" ? word.length !== clue.word.length : chosen.length !== SWITCHES[floor - 1]}
            onClick={check}>{room === "code" ? "Check the code" : "Check the switches"}</button>
          <button className="quiet-button" type="button" disabled={hintLevel >= HINTS}
            onClick={() => { setHintLevel(hintLevel + 1); setHints(hints + 1); }}>
            {hintLevel >= HINTS ? "No hints left in this room" : `Take a hint (${HINTS - hintLevel} left)`}
          </button>
        </div>
      )}
    </div>
  );
}
