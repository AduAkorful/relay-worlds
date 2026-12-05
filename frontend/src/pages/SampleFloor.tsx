import { useEffect, useState } from "react";
import { actingSeat } from "../chain/rooms";
import { floorSeed, generateCode, generateOrder, sha256 } from "../lantern/generate";
import { CodeEntry, SwitchEntry } from "../lantern/FloorEntry";
import { withPuzzles, type FloorClue } from "../lantern/clue";

// The sample is a floor 1 made by the same generator the realms use, from a fixed seed
// that no run can have. It is checked in this page and never sent to a chain.
const sampleSalt = "relay-worlds-sample";
const sampleLetters = 4;
const sampleSwitches = 4;
const floor = 1;
const codeSeat = actingSeat(floor, "code");
const switchSeat = actingSeat(floor, "sequence");
const seatName = { a: "Player A", b: "Player B" } as const;

type Stage = "code" | "switches" | "done";

export async function sampleClue(): Promise<FloorClue> {
  const seed = await floorSeed(sampleSalt, 1, floor);
  const key = await sha256(new TextEncoder().encode(sampleSalt));
  const code = await generateCode(seed, key, sampleLetters);
  const order = await generateOrder(seed, code.word, sampleSwitches);
  const clue = {
    word: code.word,
    sequence: code.sequence,
    legend: code.letters.map((letter, index) => ({ letter, color: code.colors[index] ?? "" })),
    order,
  };
  return withPuzzles(clue, seed, "gentle", floor);
}

export function SampleFloor() {
  const [active, setActive] = useState(false);
  const [clue, setClue] = useState<FloorClue | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<"a" | "b">(codeSeat);
  const [stage, setStage] = useState<Stage>("code");
  const [word, setWord] = useState("");
  const [chosen, setChosen] = useState<number[]>([]);
  const [blink, setBlink] = useState(false);

  useEffect(() => {
    if (!active || clue) return;
    let live = true;
    sampleClue().then((next) => { if (live) setClue(next); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [active, clue]);

  function restart() {
    setStage("code");
    setView(codeSeat);
    setWord("");
    setChosen([]);
    setBlink(false);
  }

  function checkCode() {
    if (!clue) return;
    if (word === clue.word) {
      setBlink(false);
      setStage("switches");
      return;
    }
    setBlink(true);
  }

  function checkSwitches() {
    if (!clue) return;
    if (chosen.join(" ") === clue.order.join(" ")) {
      setBlink(false);
      setStage("done");
      return;
    }
    setBlink(true);
    setChosen([]);
  }

  const actor = stage === "switches" ? switchSeat : codeSeat;

  return <section id="sample" className="prose-section sample-floor">
    <h2>Try a sample floor</h2>
    <p>One floor, both screens. The player who acts sees the room and describes it; the other holds the keeper's ledger and works out the answer from it. Switch screens to play both seats. <b>Sample</b> · nothing is signed or sent to a chain.</p>
    {!active ? <button className="flame-button" type="button" onClick={() => setActive(true)}>Play sample</button> : failed ? (
      <p role="alert">The sample floor could not be made in this browser.</p>
    ) : !clue ? (
      <p className="chain-status" role="status"><span className="chain-dot" />Making the sample floor…</p>
    ) : stage === "done" ? (
      <>
        <p role="status">The sample floor is clear. In a run, the vault opens after the last floor, and the chain records every handoff.</p>
        <div className="action-buttons">
          <a className="flame-button" href="/">Find a world to play with a partner</a>
          <button className="quiet-button" type="button" onClick={restart}>Play it again</button>
        </div>
      </>
    ) : (
      <>
        <div className="segmented" role="tablist" aria-label="Whose screen">
          {(["a", "b"] as const).map((seat) => (
            <button key={seat} type="button" role="tab" aria-selected={view === seat} onClick={() => setView(seat)}>
              {seatName[seat]}'s screen{seat === actor ? " · acts" : ""}
            </button>
          ))}
        </div>
        <p className="room-kicker">{stage === "code" ? "The Signal Room" : "The switches"} · {seatName[actor]} acts</p>
        {stage === "code" ? (
          <CodeEntry clue={clue} seat={view} actor={codeSeat} split word={word} blink={blink}
            onChange={(next) => { setWord(next); setBlink(false); }} />
        ) : (
          <SwitchEntry clue={clue} count={sampleSwitches} seat={view} codeActor={codeSeat} actor={switchSeat} split chosen={chosen} blink={blink}
            onToggle={(value) => {
              setBlink(false);
              setChosen((current) => current.includes(value) ? current.filter((item) => item !== value) : [...current, value]);
            }} />
        )}
        {blink && (
          <p className="reject-note" role="alert">
            <span className="reject-aside">The light blinked.</span>
            <b>{stage === "code" ? "That code is incorrect." : "That switch order is incorrect."}</b>
            <span>In a run, that miss is recorded. Change it and try again.</span>
          </p>
        )}
        {view !== actor && <p className="half-note">{seatName[actor]} makes this move. Switch to their screen when you've worked out the answer.</p>}
        {view === actor && stage === "code" && (
          <button className="flame-button" type="button" disabled={word.length !== clue.word.length} onClick={checkCode}>Check the code</button>
        )}
        {view === actor && stage === "switches" && (
          <button className="flame-button" type="button" disabled={chosen.length !== sampleSwitches} onClick={checkSwitches}>Check the switches</button>
        )}
      </>
    )}
  </section>;
}
