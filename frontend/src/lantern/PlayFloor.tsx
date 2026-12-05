import { useEffect, useMemo, useRef, useState } from "react";
import type { AppConfig } from "../config";
import type { Progress } from "../chain/progress";
import { parseClue } from "../chain/clue";
import { actingSeat, roomPaths } from "../chain/rooms";
import { readTiers, type TierRow } from "../chain/tiers";
import { queryString, transactionLink } from "../gno";
import { floorKey, hexOf } from "../keys/anchor";
import { loadPrivateKey, makeFloorKey } from "../keys/floorKey";
import { openSecret, sealRecovery } from "../keys/seal";
import { saveRunSecret } from "../keys/secret";
import { floorSeed, generateCode, generateOrder, hintSentence, puzzleVersion } from "./generate";
import { floorHint, withPuzzles, type FloorClue } from "./clue";
import { useWorld } from "../worlds/context";
import { matchesAnchor, readRecovery, recoveryContext, secretFor, secretId, type Recovery } from "../keys/recovery";
import type { GuestRoom } from "../chain/directory";
import { CodeEntry, SwitchEntry } from "./FloorEntry";
import type { TxSheet } from "../ui/SigningSheet";
import { browserAdena, sendCall } from "../wallet/adena";
import { hasOutstanding, remember } from "../wallet/watch";
import { useEnteredGuests } from "../chain/catalog";
import { sendWithSession } from "../session/chain";
import { lanternScope } from "../session/scope";
import { useSession } from "../session/useSession";
import { ReadySession } from "../ui/ReadySession";
import { PlayerName } from "../ui/PlayerName";
import type { ChronicleItem } from "../ui/GameFrame";
import { reducedMotion } from "../motion/choreo";
import { FloorDoor } from "./FloorDoor";
import { LanternTable, type Rung } from "./LanternTable";

export function PlayFloor({ config, worldId, lobby, progress, seat, address, nodeDown, height, onConnect, onSheet, guests = [], needsResult = false }: {
  config: AppConfig;
  worldId: string;
  lobby: string;
  progress: Progress;
  seat: "a" | "b";
  address: string;
  nodeDown: boolean;
  height: string;
  onConnect: () => void;
  onSheet: (sheet: TxSheet | null) => void;
  guests?: GuestRoom[];
  needsResult?: boolean;
}) {
  const { batonNoun } = useWorld();
  const rooms = useMemo(() => roomPaths(lobby), [lobby]);
  const scope = useMemo(() => (rooms ? lanternScope(rooms) : null), [rooms]);
  const keyed = useSession(config, address, scope);
  const [sending, setSending] = useState(false);
  const entered = useEnteredGuests(config, guests, lobby, progress.runId, progress.stage === "guest" || progress.stage === "complete");
  const [tier, setTier] = useState<TierRow | null>(null);
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const [recoveryStatus, setRecoveryStatus] = useState("");
  const [keyMissing, setKeyMissing] = useState(false);
  const [keyRevision, setKeyRevision] = useState(0);
  const identity = secretId(config, lobby, progress);
  const canSign = useRef(!nodeDown);
  canSign.current = !nodeDown;
  const [clue, setClue] = useState<FloorClue | null>(null);
  const [versionNote, setVersionNote] = useState("");
  const [problem, setProblem] = useState("");
  const [word, setWord] = useState("");
  const [chosen, setChosen] = useState<number[]>([]);
  const [blink, setBlink] = useState(false);
  const generation = useRef(0);
  const floor = progress.floors[progress.floor - 1];
  const misses = progress.stage === "sequence" ? floor?.missSequence ?? 0 : floor?.missCode ?? 0;
  const seen = useRef(misses);

  useEffect(() => {
    if (misses > seen.current) setBlink(true);
    seen.current = misses;
  }, [misses]);

  useEffect(() => {
    const controller = new AbortController();
    void readTiers(config, lobby, controller.signal).then((rows) => {
      if (!controller.signal.aborted) setTier(rows.find((row) => row.id === progress.tier) ?? null);
    }).catch(() => undefined);
    return () => controller.abort();
  }, [config, lobby, progress.tier]);

  useEffect(() => {
    if (!rooms || !tier || (progress.stage !== "code" && progress.stage !== "sequence")) return;
    const controller = new AbortController();
    void loadClue(config, rooms.signal, progress, tier, seat, identity, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setClue(result.clue);
      setVersionNote(result.note);
      setKeyMissing(result.missing === true);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setProblem(error instanceof Error ? error.message : "This floor could not be read.");
    });
    return () => controller.abort();
  }, [config, rooms, progress, tier, seat, identity, keyRevision]);

  useEffect(() => {
    if (!progress.split || (progress.stage !== "code" && progress.stage !== "sequence")) return;
    const controller = new AbortController();
    void readRecovery(config, lobby, progress.runId, AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)])).then((next) => {
      if (controller.signal.aborted) return;
      setRecovery((previous) => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    }).catch(() => {
      if (!controller.signal.aborted) setRecoveryStatus("The recovery request could not be read. Waiting to retry.");
    });
    return () => controller.abort();
  }, [config, lobby, progress]);

  const request = recovery?.[seat];
  const otherSeat = seat === "a" ? "b" : "a";
  const partnerRequest = recovery?.[otherSeat];
  useEffect(() => {
    if (!request?.sealed || !request.sender) return;
    let live = true;
    void (async () => {
      const privateKey = await loadPrivateKey(request.recipient);
      if (!privateKey) {
        if (live) setRecoveryStatus("This request belongs to another browser. Register a replacement here.");
        return;
      }
      const secret = await openSecret(privateKey, request.sender, request.sealed, recoveryContext(identity, seat, request));
      if (!(await matchesAnchor(secret, progress))) throw new Error("The recovered key does not match this run.");
      if (!live) return;
      await saveRunSecret(identity, secret);
      if (!live) return;
      setRecoveryStatus("Floor key recovered.");
      setKeyRevision((revision) => revision + 1);
    })().catch(() => {
      if (live) setRecoveryStatus("The delivery could not be verified. Ask your partner to resend or register a replacement.");
    });
    return () => { live = false; };
  }, [identity, request, seat]); // The identity includes the anchor and the run whose floor count is fixed.

  useEffect(() => {
    return () => { generation.current++; };
  }, []);

  const codeActor = actingSeat(progress.floor, "code");
  const switchActor = actingSeat(progress.floor, "sequence");
  const expired = budgetPassed(progress, height) && (progress.stage === "code" || progress.stage === "sequence");
  const deadlinePassed = useRef(expired);
  deadlinePassed.current = expired;
  const landing = !expired && progress.stage === "code" && progress.floor > 1 && (floor?.missCode ?? 0) === 0 && (floor?.codeHeight ?? 0) === 0;
  const hintRoom = progress.stage === "sequence" ? "sequence" : "code";
  const hint = progress.hintLevel > 0 && clue ? floorHint(clue, hintRoom, progress.hintLevel) || hintSentence(hintRoom, progress.hintLevel, clue.word, clue.order) : "";
  const switchCount = clue?.order.length || tier?.switches[progress.floor - 1] || 0;

  // A solve or a cleared floor plays a moment on the read that shows it, then the next room slides in.
  // The page stays mounted across rooms, so the last room's clue is still here to lock in gold.
  const [moment, setMoment] = useState<Moment>(null);
  const lastRoom = useRef({ floor: progress.floor, stage: progress.stage });
  const momentTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (momentTimer.current) clearTimeout(momentTimer.current); }, []);
  useEffect(() => {
    const before = lastRoom.current;
    if (before.floor === progress.floor && before.stage === progress.stage) return;
    lastRoom.current = { floor: progress.floor, stage: progress.stage };
    setWord("");
    setChosen([]);
    setBlink(false);
    setProblem("");
    setClue(null);
    if (momentTimer.current) clearTimeout(momentTimer.current);
    const solved = before.stage === "code" && progress.stage === "sequence" && before.floor === progress.floor;
    const cleared = before.stage === "sequence" && (progress.floor > before.floor || progress.stage === "finale");
    if (reducedMotion() || (!solved && !cleared)) { setMoment(null); return; }
    setMoment(solved && clue ? { kind: "solve", clue } : { kind: "clear", floor: before.floor, last: progress.stage === "finale" });
    momentTimer.current = setTimeout(() => setMoment(null), solved ? 1000 : 1700);
  }, [progress.floor, progress.stage]); // eslint-disable-line react-hooks/exhaustive-deps -- the clue is read as it was in the last room

  if (!rooms) return <p className="room-line">This world doesn't name its rooms.</p>;

  async function sign(pkg: string, func: string, args: string[], fallback: string, facts: [string, string][]) {
    const mine = ++generation.current;
    const title = actionTitle(func, args, Boolean(progress.bank.seat));
    const shown: [string, string][] = [...facts, ["Realm call", func]];
    if (keyed.session.status === "ready" && keyed.session.key && scope?.paths.includes(pkg)) {
      onSheet({ stage: "confirm", title, facts: shown, busy: false, fallback, signLabel: "Sign with the session key", onSign: () => { void sendKeyed(mine, pkg, func, args); } });
      return;
    }
    const client = browserAdena();
    if (!client) { onConnect(); return; }
    onSheet({ stage: "confirm", title, facts: shown, busy: false, fallback, onSign: () => { void send(mine, pkg, func, args, fallback, shown, title); } });
  }

  /** Signs with this browser's session key and waits for the block. No wallet popup. */
  async function sendKeyed(mine: number, pkg: string, func: string, args: string[]) {
    onSheet(null);
    const key = keyed.session.key;
    if (generation.current !== mine || !key || !scope) return;
    if (!canSign.current || (deadlinePassed.current && func !== "Settle")) return;
    setProblem("");
    setSending(true);
    try {
      const result = await sendWithSession(config, address, key, pkg, func, args, scope.gas);
      void keyed.refresh();
      if (generation.current !== mine) return;
      if (!result.ok) setProblem(result.message);
    } catch (error) {
      if (generation.current === mine) setProblem(error instanceof Error ? error.message : "The session key could not send the move.");
    } finally {
      setSending(false);
    }
  }

  async function send(mine: number, pkg: string, func: string, args: string[], fallback: string, facts: [string, string][], title: string) {
    if (generation.current !== mine) return;
    if (!canSign.current || (deadlinePassed.current && func !== "Settle")) { onSheet(null); return; }
    if (hasOutstanding(config, address, pkg, progress.runId, func)) {
      onSheet(null);
      setProblem("This move already has a transaction awaiting confirmation.");
      return;
    }
    const client = browserAdena();
    if (!client) { onConnect(); return; }
    onSheet({ stage: "confirm", title, facts, busy: true, fallback, onSign: () => undefined });
    try {
      const result = await sendCall(client, config.chainId, address, pkg, func, args);
      if (result.kind === "sent") {
        remember(config, { hash: result.hash, kind: "move", action: func, worldId, target: pkg, address, runId: progress.runId });
        if (generation.current === mine) onSheet(null);
        return;
      }
      if (generation.current !== mine) return;
      if (result.kind === "rejected") { onSheet({ stage: "rejected" }); return; }
      onSheet({ stage: "failed", message: result.kind === "failed" ? result.message : "Adena could not sign.", fallback });
    } catch (error) {
      if (generation.current !== mine) return;
      onSheet({ stage: "failed", message: error instanceof Error ? error.message : "Adena could not sign.", fallback });
    }
  }

  async function currentKey(): Promise<string> {
    if (!progress.split) return "";
    const revealed = floor?.key ?? "";
    if (revealed) return revealed;
    const secret = await secretFor(identity, progress, seat);
    if (!secret) throw new Error("This browser doesn't have the floor key.");
    return hexOf(await floorKey(secret, BigInt(progress.runId), progress.floors.length, progress.floor));
  }

  const run = progress.runId;
  const n = String(progress.floor);
  const playing = progress.stage === "code" || progress.stage === "sequence";

  const sessionCard = scope && !expired && (playing || progress.stage === "finale") && (
    <ReadySession config={config} scope={scope} session={keyed.session} nodeDown={nodeDown} onRegister={keyed.register} onForget={keyed.forget} onSheet={onSheet} onConnect={onConnect} />
  );
  const bankBox = landing && (
    <section className="game-box landing-banner" aria-label="Bank">
      <p>{progress.floor - 1} {progress.floor - 1 === 1 ? "floor" : "floors"} cleared. Bank {progress.floor - 1 === 1 ? "it" : "them"}, or keep going.</p>
      {progress.bank.seat === seat ? <p>Your partner confirms the bank.</p> : (
        <button className="flame-button" type="button" disabled={nodeDown} onClick={() => {
          const fallback = transactionLink(config, rooms.vault, "Bank", { runID: run });
          void sign(rooms.vault, "Bank", [run], fallback, [["Run", run], ["Floors", String(progress.floor - 1)]]);
        }}>{progress.bank.seat ? "Confirm the bank" : `Bank ${progress.floor - 1} ${progress.floor - 1 === 1 ? "floor" : "floors"}`}</button>
      )}
    </section>
  );
  const rekeyCard = progress.split && !expired && playing &&
    (keyMissing || Boolean(partnerRequest?.version && partnerRequest.version !== "0") || recoveryStatus) && (
    <div className="rekey-card">
      {keyMissing && <>
        <p>A partner who still has the key can restore it here.</p>
        <button className="quiet-button" type="button" disabled={nodeDown} onClick={() => { void rekey(); }}>
          {request?.recipient ? "Replace recovery request" : "Register a new key"}
        </button>
      </>}
      {partnerRequest?.recipient && !keyMissing && (
        <button className="quiet-button" type="button" disabled={nodeDown} onClick={() => { void sendSealed(); }}>
          {partnerRequest.sealed ? "Resend the key" : "Send the key"}
        </button>
      )}
      {recoveryStatus && <p role="status">{recoveryStatus}</p>}
      {keyMissing && <button className="quiet-button" type="button" disabled={nodeDown} onClick={() => {
        const fallback = transactionLink(config, rooms.signal, "Settle", { runID: run, reason: "keys" });
        void sign(rooms.signal, "Settle", [run, "keys"], fallback, [["Run", run], ["Outcome", "End this run for both players."]]);
      }}>End run for lost keys</button>}
    </div>
  );

  // The floor's game: the shared frame, with the room on the stage.
  if (playing || moment) {
    const room = moment?.kind === "solve" ? "code" : moment?.kind === "clear" ? "sequence" : progress.stage as "code" | "sequence";
    const actor = moment ? null : room === "code" ? codeActor : switchActor;
    const shownFloor = moment?.kind === "clear" ? moment.floor : progress.floor;
    const yours = actor === seat;
    const status = moment?.kind === "solve" ? { title: "The code is right.", note: "The switch room wakes.", tone: "good" as const }
      : moment?.kind === "clear" ? { title: `Floor ${moment.floor} cleared.`, note: moment.last ? "The vault is next." : `Floor ${moment.floor + 1} is below. The seats swap.`, tone: "good" as const }
        : expired ? { title: "This floor's deadline has passed.", note: "Record the ending to close the run.", tone: "alert" as const }
          : sending ? { title: "Your move is on its way to the chain.", note: "The page moves on when the block shows it." }
            : { title: yours ? (room === "code" ? "Your move: type the code" : "Your move: throw the levers") : (room === "code" ? `${seatName[actor ?? codeActor]} types the code` : `${seatName[actor ?? switchActor]} throws the levers`),
              note: yours ? (progress.split ? "Your partner holds the other half. Talk it through." : "Both halves are on your screen in an open run.") : "Work out the answer from your ledger and tell your partner. They make this move." };
    let stage;
    if (moment?.kind === "clear") {
      stage = <FloorDoor floor={moment.floor} last={moment.last} />;
    } else if (moment?.kind === "solve") {
      stage = <CodeEntry clue={moment.clue} seat={seat} actor={codeActor} split={progress.split} word={moment.clue.word} blink={false} locked flare onChange={() => undefined} />;
    } else {
      stage = (
        <>
          {versionNote && <p className="field-error" role="alert">{versionNote}</p>}
          {progress.stage === "code" && clue && (
            <CodeEntry clue={clue} seat={seat} actor={codeActor} split={progress.split} word={word} blink={blink} hintLevel={progress.hintLevel} onChange={(next) => { setWord(next); setBlink(false); }} />
          )}
          {progress.stage === "sequence" && clue && (
            <SwitchEntry clue={clue} count={switchCount} seat={seat} codeActor={codeActor} actor={switchActor} split={progress.split} chosen={chosen} blink={blink} onToggle={(value) => {
              setBlink(false);
              setChosen((current) => current.includes(value) ? current.filter((item) => item !== value) : [...current, value]);
            }} />
          )}
          {blink && (
            <p className="reject-note" role="alert">
              <span className="reject-aside">The {batonNoun} blinked.</span>
              <b>{progress.stage === "sequence" ? "That switch order is incorrect." : "That code is incorrect."}</b>
              <span>Change it and try again.</span>
            </p>
          )}
          {!clue && !versionNote && <p className="half-note" role="status">{keyMissing ? "This browser is missing the floor key." : "Reading the floor…"}</p>}
          {hint && <p className="hint-line">Hint: {hint}</p>}
          {problem && <p className="field-error" role="alert">{problem}</p>}
          {!yours && clue && <p className="half-note">Your partner makes this move.</p>}
          {yours && clue && (
            <div className="lantern-stage-actions">
              {progress.stage === "code" ? (
                <button className="flame-button" type="button" disabled={nodeDown || expired || sending || word.length !== clue.word.length} onClick={() => { void submitCode(); }}>Send the code</button>
              ) : (
                <button className="flame-button" type="button" disabled={nodeDown || expired || sending || chosen.length !== switchCount || switchCount < 1} onClick={() => { void submitOrder(); }}>Set the switches</button>
              )}
            </div>
          )}
          {sending && <p className="chain-status" role="status"><span className="chain-dot" />Your move is on its way to the chain.</p>}
        </>
      );
    }
    const hintsUsed = room === "code" ? (floor?.hintCode ?? 0) : (floor?.hintSequence ?? 0);
    return (
      <LanternTable
        viewer={seat}
        names={{ a: progress.seats.a ? <PlayerName address={progress.seats.a} /> : seatName.a, b: progress.seats.b ? <PlayerName address={progress.seats.b} /> : seatName.b }}
        room={room}
        actor={actor}
        codeActor={actingSeat(shownFloor, "code")}
        floor={shownFloor}
        floors={progress.floors.length}
        ladder={ladderOf(worldId, progress, moment?.kind === "clear" ? moment.floor : 0)}
        triesLeft={moment ? null : progress.triesLeft}
        triesMax={moment ? 0 : tier?.attempts ?? 0}
        hintsUsed={Math.max(hintsUsed, progress.hintLevel)}
        hintsMax={tier?.hintLevels ?? 0}
        status={status}
        stageKey={moment?.kind === "clear" ? `door-${moment.floor}` : `${progress.floor}-${room}`}
        stage={stage}
        before={sessionCard}
        panelTop={bankBox}
        actions={!moment && playing && !expired && tier && progress.hintLevel < tier.hintLevels ? (
          <button className="quiet-button" type="button" disabled={nodeDown} onClick={() => {
            const pkg = progress.stage === "code" ? rooms.signal : rooms.switches;
            const fallback = transactionLink(config, pkg, "Hint", { runID: run, floor: n });
            void sign(pkg, "Hint", [run, n], fallback, [["Run", run], ["Floor", n]]);
          }}>Take a hint</button>
        ) : expired ? (
          <button className="quiet-button" type="button" disabled={nodeDown} onClick={() => {
            const fallback = transactionLink(config, rooms.signal, "Settle", { runID: run, reason: "" });
            void sign(rooms.signal, "Settle", [run, ""], fallback, [["Run", run], ["Reason", "The block budget has passed."]]);
          }}>Record the ending</button>
        ) : null}
        panelEnd={rekeyCard}
        chronicle={chronicleOf(progress)}
      />
    );
  }

  return (
    <div className="signal-stage">
      {sessionCard}
      {versionNote && <p className="field-error" role="alert">{versionNote}</p>}
      {problem && <p className="field-error" role="alert">{problem}</p>}
      {sending && <p className="chain-status" role="status"><span className="chain-dot" />Your move is on its way to the chain.</p>}
      {progress.stage === "finale" && (
        <button className="flame-button" type="button" disabled={nodeDown} onClick={() => {
          const fallback = transactionLink(config, rooms.vault, "OpenVault", { runID: run });
          void sign(rooms.vault, "OpenVault", [run], fallback, [["Run", run]]);
        }}>Open the vault</button>
      )}
      {(progress.stage === "guest" || progress.stage === "complete") && guests.filter((guest) => !entered.has(guest.path)).map((guest) => (
        <button key={guest.path} className="flame-button" type="button" disabled={nodeDown} onClick={() => {
          const fallback = transactionLink(config, guest.path, "Enter", { lobby, runID: run });
          void sign(guest.path, "Enter", [lobby, run], fallback, [["Run", run], ["Room", guest.title || guest.path], ["Publisher", guest.path.split("/")[2] ?? ""], ["Target", guest.path]]);
        }}>Enter {guest.title || "the guest room"}</button>
      ))}
      {needsResult && <button className="flame-button" disabled={nodeDown} onClick={() => {
        const fallback = transactionLink(config, rooms.vault, "OpenVault", { runID: run });
        void sign(rooms.vault, "OpenVault", [run], fallback, [["Run", run]]);
      }}>Record result</button>}
    </div>
  );

  async function submitCode() {
    try {
      const key = await currentKey();
      const args = { runID: run, floor: n };
      const fallback = transactionLink(config, rooms!.signal, "Solve", args);
      const facts: [string, string][] = [["Run", run], ["Floor", n], ["Code", word]];
      if (key) facts.push(["Fallback", "Enter the floor key directly on the form."]);
      await sign(rooms!.signal, "Solve", [run, n, word, key], fallback, facts);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "This browser doesn't have the floor key.");
    }
  }

  async function submitOrder() {
    try {
      const key = await currentKey();
      const order = chosen.join(" ");
      const args = { runID: run, floor: n };
      const fallback = transactionLink(config, rooms!.switches, "SetSwitches", args);
      const facts: [string, string][] = [["Run", run], ["Floor", n], ["Order", order]];
      if (key) facts.push(["Fallback", "Enter the floor key directly on the form."]);
      await sign(rooms!.switches, "SetSwitches", [run, n, order, key], fallback, facts);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "This browser doesn't have the floor key.");
    }
  }

  async function rekey() {
    try {
      const made = await makeFloorKey();
      const fallback = transactionLink(config, lobby, "Rekey", { runID: run, pub: made.publicHex });
      await sign(lobby, "Rekey", [run, made.publicHex], fallback, [["Run", run]]);
    } catch (error) {
      setRecoveryStatus(error instanceof Error ? error.message : "A recovery request could not be prepared.");
    }
  }

  async function sendSealed() {
    if (!partnerRequest?.recipient) return;
    try {
      const secret = await secretFor(identity, progress, seat);
      if (!secret) throw new Error("This browser doesn't have the floor key.");
      const { sender, sealed } = await sealRecovery(partnerRequest.recipient, secret, recoveryContext(identity, otherSeat, partnerRequest));
      const args = { runID: run, version: partnerRequest.version, recipient: partnerRequest.recipient, sender, sealed };
      const fallback = transactionLink(config, lobby, "SendKey", args);
      await sign(lobby, "SendKey", Object.values(args), fallback, [["Run", run], ["Request", partnerRequest.version]]);
    } catch (error) {
      setRecoveryStatus(error instanceof Error ? error.message : "The recovery key could not be sent.");
    }
  }
}

/** The sheet title in the player's words. The realm function stays in the facts. */
function actionTitle(func: string, args: string[], bankProposed: boolean): string {
  switch (func) {
    case "Solve": return "Send the code";
    case "SetSwitches": return "Set the switches";
    case "Hint": return "Take a hint";
    case "Bank": return bankProposed ? "Confirm the bank" : "Propose a bank";
    case "OpenVault": return "Open the vault";
    case "Enter": return "Enter the guest room";
    case "Settle": return args[1] === "keys" ? "End the run for both players" : "Record the ending";
    case "Rekey": return "Register a new key";
    case "SendKey": return "Send your partner the key";
    default: return func;
  }
}

async function loadClue(config: AppConfig, signal: string, progress: Progress, tier: TierRow, seat: "a" | "b", identity: string, abort: AbortSignal): Promise<{ clue: FloorClue | null; note: string; missing?: boolean }> {
  if (!progress.split) {
    const text = await queryString(config, `${signal}.GetClue(${progress.runId}, ${progress.floor})`, abort);
    const open = parseClue(text);
    // The chain's open clue is the v1 legend; the app draws this floor's puzzle on the same answers.
    const salt = await queryString(config, `${signal}.Salt`, abort);
    if (!salt) return { clue: open, note: "" };
    const seed = await floorSeed(salt, Number(progress.runId), progress.floor);
    return { clue: await withPuzzles(open, seed, progress.tier, progress.floor), note: "" };
  }
  const remote = await queryString(config, `${signal}.PuzzleVersion()`, abort);
  const local = await puzzleVersion();
  if (remote !== local) return { clue: null, note: "This app is out of date for these realms." };
  const letters = tier.letters[progress.floor - 1];
  const switches = tier.switches[progress.floor - 1];
  if (!letters || !switches) return { clue: null, note: "" };
  // Each world's Signal Room publishes its own generator salt, so the app never keeps a copy.
  const salt = await queryString(config, `${signal}.Salt`, abort);
  if (!salt) return { clue: null, note: "" };
  const secret = await secretFor(identity, progress, seat);
  if (!secret) return { clue: null, note: "", missing: true };
  const key = await floorKey(secret, BigInt(progress.runId), progress.floors.length, progress.floor);
  const seed = await floorSeed(salt, Number(progress.runId), progress.floor);
  const code = await generateCode(seed, key, letters);
  const order = progress.stage === "sequence" ? await generateOrder(seed, code.word, switches) : [];
  const clue = { word: code.word, sequence: code.sequence, legend: code.letters.map((letter, index) => ({ letter, color: code.colors[index] ?? "" })), order };
  return { clue: await withPuzzles(clue, seed, progress.tier, progress.floor), note: "" };
}

function budgetPassed(progress: Progress, height: string): boolean {
  const { start, length } = progress.budget;
  if (length <= 0 || start <= 0 || !/^\d+$/.test(height) || height.length > 15) return false;
  return start + length - Number(height) <= 0;
}

type Moment = { kind: "solve"; clue: FloorClue } | { kind: "clear"; floor: number; last: boolean } | null;
const seatName = { a: "Player A", b: "Player B" } as const;

/** The descent in the side panel: each floor with its state, linked to its replay. */
function ladderOf(worldId: string, progress: Progress, clearing: number): Rung[] {
  return progress.floors.map((record, index) => {
    const n = index + 1;
    const banked = n <= progress.banked;
    const cleared = record.sequenceHeight > 0 || n === clearing;
    const state: Rung["state"] = banked ? "banked" : cleared ? "cleared" : n === progress.floor && !clearing ? "current" : "ahead";
    return { n, state, href: cleared || n <= progress.floor ? `/w/${worldId}/run/${progress.runId}/floor/${n}` : undefined };
  });
}

/** What the chain has recorded on each floor so far, newest first. */
function chronicleOf(progress: Progress): ChronicleItem[] {
  const items: ChronicleItem[] = [];
  progress.floors.forEach((record, index) => {
    const n = index + 1;
    if (record.missCode > 0) items.push({ key: `mc${n}`, text: `Floor ${n}: ${record.missCode} wrong ${record.missCode === 1 ? "code" : "codes"}. The light blinked.` });
    if (record.codeHeight > 0) items.push({ key: `c${n}`, text: `Floor ${n}: the code was right, at height ${record.codeHeight}. The switch room woke.` });
    if (record.missSequence > 0) items.push({ key: `ms${n}`, text: `Floor ${n}: the levers slipped back ${record.missSequence === 1 ? "once" : `${record.missSequence} times`}.` });
    if (record.sequenceHeight > 0) items.push({ key: `s${n}`, text: `Floor ${n}: the levers held, at height ${record.sequenceHeight}. The floor's door opened.` });
  });
  return items.reverse();
}
