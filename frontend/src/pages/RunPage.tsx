import { useEffect, useMemo, useRef, useState } from "react";
import { Epigraph } from "../ui/Epigraph";
import type { RefObject } from "react";
import { useCatalog, useGuestRooms } from "../chain/catalog";
import { useHealth } from "../chain/health";
import type { FloorRecord, Progress } from "../chain/progress";
import { presentRun, runTab } from "../chain/progress";
import { harvestLine } from "../orchard/words";
import { failureSentence, pairBestExpression, pairBestRun, resultLine, type RunResult } from "../chain/record";
import { actingSeat } from "../chain/rooms";
import { useRun } from "../chain/runStore";
import type { AppConfig } from "../config";
import { canonicalRunId, gnoQuote, packageLink, queryString, realmLink, realmPathLink } from "../gno";
import { playEnter, playFailed, playRejected, playTransition } from "../motion/choreo";
import { shareLink } from "../share/share";
import { playCue, playStepCue } from "../sound/sound";
import { ReplayText } from "../ui/ClueView";
import { RoomHeading, roomNumeral } from "../ui/RoomHeading";
import { readTiers, type TierRow } from "../chain/tiers";
import { NodeBanner } from "../ui/NodeBanner";
import { RunLayout } from "../ui/RunLayout";
import type { ProofEntry } from "../ui/Rail";
import { SigningSheet, type TxSheet } from "../ui/SigningSheet";
import { useAccount } from "../wallet/account";
import { dismissTx, usePending } from "../wallet/watch";
import { AcceptRun } from "./AcceptRun";
import type { GuestRoom } from "../chain/directory";
import { DuelHall } from "./DuelHall";
import { OrchardHillside } from "./OrchardHillside";
import { PlayFloor } from "./PlayFloor";
import { presentationFor } from "../worlds/registry";
import type { World } from "../worlds/types";
import { UnknownWorldPage } from "./EdgePages";
import { MissingRunPage } from "./MissingRun";

export function RunPage({ config, worldId, runId }: { config: AppConfig; worldId: string; runId: string }) {
  const catalog = useCatalog(config);
  const entry = catalog.worlds?.find((world) => world.id === worldId);
  const presentation = presentationFor(worldId);
  const readable = canonicalRunId(runId);
  const view = useRun(config, entry?.hub ?? "", entry?.lobby ?? "", entry?.record ?? "", entry && readable ? runId : "");
  const health = useHealth(config);
  const account = useAccount(config);
  const address = account.wallet.kind === "connected" ? account.wallet.address : "";
  const pending = usePending(config, address);
  const [tx, setTx] = useState<TxSheet | null>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  // One object per world and name: the run motion replays its transition whenever `world` changes.
  const entryName = entry?.name;
  const world = useMemo(() => (presentation && entryName ? { ...presentation, name: entryName } : null), [presentation, entryName]);
  const progress = view.progress;
  const finishedRun = progress?.stage === "guest" || progress?.stage === "complete";
  // Guest discovery is read apart from progress, so a slow guest never holds up the run.
  const guestRooms = useGuestRooms(config, finishedRun ? worldId : "");
  const railGuest = (guestRooms ?? []).find((room) => config.reviewedGuestPaths?.includes(room.path))?.path ?? "";
  const memberSeat = progress && account.wallet.kind === "connected"
    ? account.wallet.address === progress.seats.a ? "a" as const
      : account.wallet.address === progress.seats.b ? "b" as const
        : ""
    : "";

  useEffect(() => {
    if (!world || !readable || view.missing) return;
    const label = runId.padStart(3, "0");
    const tab = progress ? runTab(progress, memberSeat, !world.kind) : "";
    const signing = pending?.stage === "broadcast" || pending?.stage === "confirm"
      ? `… Confirming · Run ${label}`
      : pending?.stage === "rejected" || pending?.stage === "failed"
        ? `✕ Refused · Run ${label}`
        : "";
    document.title = signing || tab || `Run ${label} · ${world.name}`;
  }, [world, readable, view.missing, runId, progress, memberSeat, pending]);

  if (!catalog.worlds) return catalog.error ? <DirectoryError message={catalog.error} /> : <Reading config={config} />;
  if (!entry || !world) return <UnknownWorldPage name={worldId} />;
  if (!readable) return <MissingRunPage config={config} world={world} malformed />;
  if (view.missing) return <MissingRunPage config={config} world={world} runId={runId} />;
  const wallet = account.wallet.kind === "connected"
    ? { ...account.wallet, role: seatRole(account.wallet.address, progress) }
    : account.wallet;
  const presented = progress ? presentRun(progress, view.replay) : null;
  const players = { a: progress?.seats.a ?? "", b: progress?.seats.b ?? "" };
  const mismatch = progress && (progress.world !== worldId || progress.runId !== runId);
  const member = progress && account.wallet.kind === "connected"
    && (account.wallet.address === progress.seats.a || account.wallet.address === progress.seats.b);
  const noteText = account.wallet.kind === "connected" && progress && !member
    ? "Your wallet isn't in this run. You're watching."
    : member
      ? ""
      : "You're watching this run.";

  return (
    <RunLayout
      world={world}
      seat={memberSeat || "spectator"}
      current={presented?.current ?? "custom"}
      holder={presented?.holder ?? null}
      runId={runId}
      players={players}
      log={progress ? proofs(config, progress, entry.hub, entry.lobby, entry.record, railGuest) : []}
      floorLine={world.kind ? "" : presented?.floorLine}
      ended={progress?.stage === "ended"}
      railNote={noteText}
      wallet={wallet}
      onConnect={account.connect}
      onDisconnect={account.disconnect}
      notice={(
        <>
          <NodeBanner config={config} />
          {view.stale && <p className="node-banner" role="status">Run state is out of date. Waiting for a fresh read before signing.</p>}
          {entry.status === "retired" && <p className="node-banner" role="status">This world is retired in the app. Existing runs and direct realm calls remain available.</p>}
        </>
      )}
      shellRef={shellRef}
      dimmed={view.stale || (health.down && !!progress)}
      overlay={(
        <SigningSheet
          chainId={config.chainId}
          account={account.sheet}
          tx={tx ?? (account.sheet ? null : pending)}
          onDismiss={() => { if (!tx && !account.sheet) dismissTx(config, address); setTx(null); account.dismiss(); }}
          onSwitch={account.useNetwork}
        />
      )}
    >
      {!progress && view.pending && (
        <div className="run-list" aria-busy="true">
          <div className="skeleton skeleton--room" />
          <p className="chain-status"><span className="chain-dot" />Reading run {runId.padStart(3, "0")}…</p>
        </div>
      )}
      {progress && <RunMotion progress={progress} world={world} shellRef={shellRef} />}
      {!progress && !view.pending && view.error && (
        <section className="room" aria-labelledby="room-title">
          <div className="room-header">
            <h1 id="room-title" className="room-title">This run could not be read</h1>
            <p className="room-line" role="alert">{view.error}</p>
          </div>
        </section>
      )}
      {progress && mismatch && (
        <section className="room" aria-labelledby="room-title">
          <div className="room-header">
            <h1 id="room-title" className="room-title">This run belongs to another world</h1>
          </div>
        </section>
      )}
      {progress && <RunSound progress={progress} />}
      {progress && presented && !mismatch && (
        <SpectatorRoom
          config={config}
          world={world}
          worldId={worldId}
          runId={runId}
          hub={entry.hub}
          lobby={entry.lobby}
          record={entry.record}
          progress={progress}
          replay={view.replay}
          head={view.head}
          result={view.result}
          resultMissing={view.resultMissing}
          resultText={view.result ? world.kind === "orchard" ? harvestLine(view.result) : resultLine(view.result, world.kind === "duel" ? { a: "Dawn (Player A)", b: "Dusk (Player B)" } : undefined) : ""}
          sealed={presented.sealed}
          current={presented.current}
          height={health.height}
          address={address}
          nodeDown={health.down || view.stale}
          onConnect={account.connect}
          onSheet={setTx}
        />
      )}
    </RunLayout>
  );
}

function SpectatorRoom({ config, world, worldId, runId, hub, lobby, record, progress, replay, head, result, resultMissing, resultText, sealed, current, height, address, nodeDown, onConnect, onSheet }: {
  config: AppConfig;
  world: World;
  worldId: string;
  runId: string;
  hub: string;
  lobby: string;
  record: string;
  progress: Progress;
  replay: string;
  head: string;
  result: RunResult | null;
  resultMissing: boolean;
  resultText: string;
  sealed: boolean;
  current: string;
  height: string;
  address: string;
  nodeDown: boolean;
  onConnect: () => void;
  onSheet: (sheet: TxSheet | null) => void;
}) {
  const roomIndex = world.rooms.findIndex((item) => item.type === current);
  const room = roomIndex >= 0 ? world.rooms[roomIndex] : undefined;
  const [tier, setTier] = useState<TierRow | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    readTiers(config, lobby, controller.signal)
      .then((rows) => { if (!controller.signal.aborted) setTier(rows.find((row) => row.id === progress.tier) ?? null); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [config, lobby, progress.tier]);
  const lapse = useBankLapse(progress);
  const viewer = address === progress.seats.a ? "a" : address === progress.seats.b ? "b" : "";
  const title = progress.stage === "ended"
    ? world.finale.ended ? <>{world.finale.ended[0]}<em>{world.finale.ended[1]}</em></> : "The run ended"
    : progress.stage === "complete"
      ? <>{world.finale.won[0]}<em>{world.finale.won[1]}</em></>
      : room?.type === "invitation" && viewer !== "b"
        ? <>Waiting for <em>Player B.</em></>
        : room
          ? <RoomHeading parts={room.heading} count={tier?.switches[progress.floor - 1]} />
          : "This run";
  const showDoor = current === "finale" || current === "guest" || current === "complete";
  const budget = budgetLine(progress, height);
  const solved = progress.floors.some((floor) => floor.codeHeight > 0 || floor.sequenceHeight > 0);
  const seat = address === progress.seats.a ? "a" : address === progress.seats.b ? "b" : "";
  const finished = progress.stage === "guest" || progress.stage === "complete";
  const rooms = useGuestRooms(config, finished ? worldId : "");
  const approved = (rooms ?? []).filter((room) => config.reviewedGuestPaths?.includes(room.path));
  const needsResult = progress.stage === "ended" && resultMissing;
  const isDuel = world.kind === "duel";
  // A world with its own game screen (the Duel's hall, Orchard's hillside) draws its own room.
  const isGame = !!world.kind;
  const playing = !isGame && seat !== "" && (progress.stage === "code" || progress.stage === "sequence" || progress.stage === "finale" || finished || needsResult);

  return (
    <section className="room" aria-labelledby="room-title">
      <div className="room-header">
        {!isGame && progress.floors.length > 0 && <FloorLadder worldId={worldId} runId={runId} progress={progress} />}
        {room && <p className="room-kicker">Room {roomNumeral(roomIndex)} · {room.place}</p>}
        <h1 id="room-title" className="room-title">{title}</h1>
        <Epigraph className="epigraph--room" line={progress.stage === "ended" ? world.finale.endedEpigraph : finished ? world.finale.wonEpigraph : room?.epigraph} />
        <div className="room-meta">
          {(progress.stage === "code" || progress.stage === "sequence") && (
            <>
              {progress.triesLeft !== null && <p className="tries-count">{progress.triesLeft} tries left</p>}
              {progress.hintLevel > 0 && <p className="hint-text">Hint level {progress.hintLevel}</p>}
              {budget && <p className="budget-line">{budget}</p>}
            </>
          )}
          {progress.bank.seat && <p className="budget-line">{progress.bank.seat === viewer ? "You proposed a bank." : progress.bank.seat === "a" ? "Player A proposed a bank." : "Player B proposed a bank."} {progress.bank.floor} {progress.bank.floor === 1 ? "floor is" : "floors are"} waiting to be kept.</p>}
          {lapse && <p className="budget-line" role="status">{lapse}</p>}
        </div>
      </div>
      <div className="signal-stage is-one">
        {progress.stage === "ended" && !resultText && <p className="room-line">{progress.failed ? failureSentence(progress.failed) : "The run ended."}</p>}
        {progress.stage === "invitation" && (
          <AcceptRun
            config={config}
            worldId={worldId}
            lobby={lobby}
            progress={progress}
            address={address}
            nodeDown={nodeDown}
            onConnect={onConnect}
            onSheet={onSheet}
          />
        )}
        {isDuel && progress.stage !== "invitation" && (
          <DuelHall
            config={config}
            worldId={worldId}
            lobby={lobby}
            progress={progress}
            address={address}
            nodeDown={nodeDown}
            onConnect={onConnect}
            onSheet={onSheet}
            guests={approved}
          />
        )}
        {world.kind === "orchard" && progress.stage !== "invitation" && (
          <OrchardHillside
            config={config}
            worldId={worldId}
            lobby={lobby}
            progress={progress}
            address={address}
            nodeDown={nodeDown}
            height={height}
            onConnect={onConnect}
            onSheet={onSheet}
            guests={approved}
            needsResult={needsResult}
          />
        )}
        {!isGame && !playing && sealed && <p className="half-note">{replay || "Sealed until this floor is solved."}</p>}
        {!isGame && !playing && !sealed && (progress.stage === "code" || progress.stage === "sequence") && (
          <ReplayText text={replay} />
        )}
        {playing && seat && (
          <PlayFloor
            key={`${lobby}/${runId}/${progress.floor}/${progress.stage}/${seat}`}
            guests={approved}
            needsResult={needsResult}
            config={config}
            worldId={worldId}
            lobby={lobby}
            progress={progress}
            seat={seat}
            address={address}
            nodeDown={nodeDown}
            height={height}
            onConnect={onConnect}
            onSheet={onSheet}
          />
        )}
        {showDoor && <world.Finale open={progress.stage !== "finale"} seed={runId} />}
        {(progress.stage === "guest" || progress.stage === "complete") && (
          <div className="room-meta">
            {resultText && <p className="room-line">{resultText}</p>}
            {rooms?.map((guest) => <GuestResult key={guest.path} config={config} guest={guest} lobby={lobby} runId={runId} />)}
            <ShareRun config={config} world={world} runId={runId} record={record} result={result} />
          </div>
        )}
        {!isGame && progress.stage === "finale" && replay && <p className="chain-text">{replay}</p>}
        {resultText && progress.stage === "ended" && <p className="room-line">{resultText}</p>}
      </div>
      <div className="room-header">
        {!isGame && (solved || head) && (
          <ul className="run-log">
            {progress.floors.map((floor, index) => {
              const n = index + 1;
              const href = realmPathLink(config, hub, `${runId}/floor/${n}`);
              return (
                <FloorLog key={n} floor={floor} n={n} href={href} />
              );
            })}
            {head && <li><a href={realmLink(config, lobby, runId)}>Chain head on the Lobby</a></li>}
          </ul>
        )}
        {!isGame && progress.floors.some(floorWasPlayed) && (
          <p className="replay-links">
            {progress.floors.map((floor, index) => {
              if (!floorWasPlayed(floor)) return null;
              const n = index + 1;
              return <a key={n} href={`/w/${worldId}/run/${runId}/floor/${n}`}>Replay floor {n}</a>;
            })}
          </p>
        )}
        <p><a className="fallback-link" href={realmLink(config, hub, runId)}>The run on gnoweb</a></p>
      </div>
    </section>
  );
}

function GuestResult({ config, guest, lobby, runId }: { config: AppConfig; guest: GuestRoom; lobby: string; runId: string }) {
  const [text, setText] = useState("");
  const [unavailable, setUnavailable] = useState(false);
  const approved = config.reviewedGuestPaths?.includes(guest.path);
  useEffect(() => {
    if (!approved) return;
    const controller = new AbortController();
    async function read() {
      try {
        const next = await queryString(config, `${guest.path}.Epilogue(${gnoQuote(lobby)}, ${runId})`,
          AbortSignal.any([controller.signal, AbortSignal.timeout(5_000)]));
        if (!controller.signal.aborted) { setText(next); setUnavailable(false); }
      } catch {
        if (!controller.signal.aborted) setUnavailable(true);
      }
    }
    void read();
    const timer = window.setInterval(() => { void read(); }, 6_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [approved, config, guest.path, lobby, runId]);
  return <div>
    <p className="room-kicker">{guest.title}</p>
    <p className={text ? "epilogue-text" : "chain-text"}>{text || (approved ? unavailable ? "Epilogue unavailable. The result is recorded." : "The epilogue opens after a seat enters." : "Third-party guest room")}</p>
    <p><a href={realmPathLink(config, guest.path, runId)}>Open this room on gnoweb</a></p>
  </div>;
}

function floorWasPlayed(floor: FloorRecord): boolean {
  return floor.codeHeight > 0 || floor.sequenceHeight > 0 || floor.missCode > 0 || floor.missSequence > 0 || floor.hintCode > 0 || floor.hintSequence > 0;
}

function FloorLog({ floor, n, href }: { floor: FloorRecord; n: number; href: string }) {
  return (
    <>
      {floor.codeHeight > 0 && <li><a href={href}>Floor {n} code sealed at height {floor.codeHeight}</a></li>}
      {floor.sequenceHeight > 0 && <li><a href={href}>Floor {n} switches sealed at height {floor.sequenceHeight}</a></li>}
    </>
  );
}

function FloorLadder({ worldId, runId, progress }: { worldId: string; runId: string; progress: Progress }) {
  return (
    <ol className="floor-ladder" aria-label="Floors">
      {progress.floors.map((floor, index) => {
        const n = index + 1;
        const failed = progress.stage === "ended" && n === progress.floor;
        const current = n === progress.floor && progress.stage !== "complete" && progress.stage !== "guest" && progress.stage !== "finale" && !failed;
        const banked = n <= progress.banked;
        const cleared = floor.sequenceHeight > 0 || banked;
        const cls = ["ladder-pip", cleared ? "is-cleared" : "", banked ? "is-banked" : "", current ? "is-current" : "", failed ? "is-failed" : ""].filter(Boolean).join(" ");
        return (
          <li key={n}>
            <a className={cls} href={`/w/${worldId}/run/${runId}/floor/${n}`} aria-current={current ? "step" : undefined}>{n}</a>
          </li>
        );
      })}
    </ol>
  );
}

function proofs(config: AppConfig, progress: Progress, hub: string, lobby: string, record: string, guest: string): ProofEntry[] {
  const codeFloor = progress.floors.findIndex((floor) => floor.codeHeight > 0);
  const sequenceFloor = progress.floors.findIndex((floor) => floor.sequenceHeight > 0);
  const out: ProofEntry[] = [];
  if (progress.stage !== "invitation") out.push({ roomKey: "invitation", href: realmLink(config, lobby, progress.runId) });
  if (codeFloor >= 0) out.push({ roomKey: "signal", href: realmPathLink(config, hub, `${progress.runId}/floor/${codeFloor + 1}`) });
  if (sequenceFloor >= 0) out.push({ roomKey: "switches", href: realmPathLink(config, hub, `${progress.runId}/floor/${sequenceFloor + 1}`) });
  if (progress.stage === "guest" || progress.stage === "complete" || progress.stage === "ended") {
    out.push({ roomKey: "vault", href: realmLink(config, record, progress.runId) });
  }
  if ((progress.stage === "guest" || progress.stage === "complete") && guest) {
    out.push({ roomKey: "bonus", href: packageLink(config, guest) });
  }
  return out;
}

function budgetLine(progress: Progress, height: string): string {
  const { start, length } = progress.budget;
  if (length <= 0) return "";
  if (start <= 0) return `Block budget: ${length} blocks.`;
  if (/^\d+$/.test(height) && height.length < 16) {
    const left = start + length - Number(height);
    if (left <= 0) return "The block budget has passed.";
    return `${left} blocks left in this floor's budget.`;
  }
  return `Block budget: ${length} blocks from height ${start}.`;
}

function seatRole(address: string, progress: Progress | null): string {
  if (!progress) return "Watching";
  if (address === progress.seats.a) return "Player A";
  if (address === progress.seats.b) return "Player B";
  return "Not in this run";
}

const stageRank: Record<string, number> = { invitation: 0, code: 1, sequence: 2, finale: 3, guest: 4, complete: 5, ended: 5 };

type Move = {
  id: number;
  from: number;
  to: number;
  fromType: "invitation" | "code" | "sequence" | "custom" | "finale" | "guest" | "complete";
  toType: "invitation" | "code" | "sequence" | "custom" | "finale" | "guest" | "complete";
  fromActor: string;
  toActor: string;
  floorChange: boolean;
  failed: boolean;
};

function stageIndex(stage: string): number {
  // A one-room world (the Duel, Orchard) plays its whole game in room 1.
  if (stage === "code" || stage === "duel" || stage === "orchard") return 1;
  if (stage === "sequence") return 2;
  if (stage === "finale") return 3;
  if (stage === "guest" || stage === "complete") return 4;
  return 0;
}

function actorFor(stage: string, floor: number): string {
  if (stage === "code") return actingSeat(Math.max(floor, 1), "code");
  if (stage === "sequence") return actingSeat(Math.max(floor, 1), "sequence");
  if (stage === "finale" || stage === "duel" || stage === "orchard") return "either";
  if (stage === "guest" || stage === "complete") return "guest";
  return "b";
}

function asRoom(stage: string): Move["fromType"] {
  if (stage === "duel" || stage === "orchard") return "custom";
  if (stage === "code" || stage === "sequence" || stage === "finale" || stage === "guest" || stage === "complete") return stage;
  return "invitation";
}

function RunMotion({ progress, world, shellRef }: { progress: Progress; world: World; shellRef: RefObject<HTMLDivElement | null> }) {
  const entered = useRef(false);
  const seen = useRef("");
  const missesSeen = useRef(-1);
  const queued = useRef<Move | null>(null);
  const [move, setMove] = useState<Move | null>(null);
  const [rejectId, setRejectId] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const onVis = () => {
      if (document.hidden || !queued.current) return;
      const next = queued.current;
      queued.current = null;
      setMove(next);
      if (next.failed) setFailed(true);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    const root = shellRef.current;
    if (!root || entered.current) return;
    entered.current = true;
    const tl = playEnter(root);
    return () => { tl.progress(1).kill(); };
  }, [progress, shellRef]);

  useEffect(() => {
    const mark = `${progress.stage}:${progress.floor}`;
    const previous = seen.current;
    seen.current = mark;
    if (!previous) return;
    const [stage = "", floor = "0"] = previous.split(":");
    const fromFloor = Number(floor);
    const next: Move = {
      id: Date.now(),
      from: stageIndex(stage),
      to: stageIndex(progress.stage === "ended" ? stage : progress.stage),
      fromType: asRoom(stage),
      toType: progress.stage === "ended" ? asRoom(stage) : asRoom(progress.stage),
      fromActor: actorFor(stage, fromFloor),
      toActor: actorFor(progress.stage === "ended" ? stage : progress.stage, progress.floor),
      // A one-room world enters its room on floor 1; that is not a new floor.
      floorChange: progress.floor !== fromFloor && asRoom(progress.stage) !== "custom",
      failed: progress.stage === "ended" && stage !== "ended",
    };
    if (next.from === next.to && !next.floorChange && !next.failed) return;
    if (document.hidden) {
      queued.current = queued.current
        ? { ...next, from: queued.current.from, fromType: queued.current.fromType, fromActor: queued.current.fromActor }
        : next;
      return;
    }
    queued.current = null;
    setMove(next);
    if (next.failed) setFailed(true);
  }, [progress]);

  useEffect(() => {
    const misses = progress.floors.reduce((sum, floor) => sum + floor.missCode + floor.missSequence, 0);
    if (missesSeen.current < 0) {
      missesSeen.current = misses;
      return;
    }
    if (misses > missesSeen.current) setRejectId((id) => id + 1);
    missesSeen.current = misses;
  }, [progress]);

  useEffect(() => {
    const root = shellRef.current;
    if (!move || !root || move.failed) return;
    const tl = playTransition(root, world, move.from, move.to, {
      fromType: move.fromType,
      toType: move.toType,
      fromActor: move.fromActor,
      toActor: move.toActor,
      floorChange: move.floorChange,
    });
    return () => { tl.progress(1).kill(); };
  }, [move, world, shellRef]);

  useEffect(() => {
    const root = shellRef.current;
    if (!rejectId || !root) return;
    const tl = playRejected(root);
    return () => { tl.progress(1).kill(); };
  }, [rejectId, shellRef]);

  useEffect(() => {
    const root = shellRef.current;
    if (!failed || !root) return;
    const tl = playFailed(root);
    return () => { tl.progress(1).kill(); };
  }, [failed, shellRef]);

  return null;
}

function RunSound({ progress }: { progress: Progress }) {
  const seen = useRef("");
  useEffect(() => {
    const misses = progress.floors.reduce((sum, floor) => sum + floor.missCode + floor.missSequence, 0);
    const mark = `${progress.stage}:${progress.floor}:${misses}:${progress.banked}`;
    const previous = seen.current;
    seen.current = mark;
    if (!previous) return;
    const [stage = "", floor = "0", missText = "0", bankedText = "0"] = previous.split(":");
    const prevFloor = Number(floor);
    const prevMiss = Number(missText);
    const prevBanked = Number(bankedText);
    if (progress.banked > prevBanked) playCue("bank");
    if (progress.stage === "ended" && stage !== "ended") playCue("refuse");
    else if (misses > prevMiss) playCue("refuse");
    const forward = progress.floor > prevFloor || (progress.floor === prevFloor && (stageRank[progress.stage] ?? 0) > (stageRank[stage] ?? 0));
    if (forward && progress.stage !== "ended") playStepCue(progress.stage);
  }, [progress]);
  return null;
}

function ShareRun({ config, world, runId, record, result }: { config: AppConfig; world: World; runId: string; record: string; result: RunResult | null }) {
  const [label, setLabel] = useState("");
  const [best, setBest] = useState<{ lobby: string; runId: string } | null | undefined>(undefined);
  const won = result && (result.outcome === "finished" || result.outcome === "banked");
  const unranked = Boolean(won && result && !result.ranked);
  const expression = result && unranked ? pairBestExpression(record, result) : "";
  useEffect(() => {
    setBest(undefined);
    if (!expression) return;
    const controller = new AbortController();
    void queryString(config, expression, controller.signal)
      .then((json) => { if (!controller.signal.aborted) setBest(pairBestRun(json)); })
      .catch(() => { if (!controller.signal.aborted) setBest(null); });
    return () => controller.abort();
  }, [config, expression]);
  async function share() {
    const mode = await shareLink(`${window.location.origin}/w/${world.id}/run/${runId}`, `Run ${runId.padStart(3, "0")} · ${world.name}`);
    if (mode === "shared") setLabel("Shared");
    if (mode === "copied") setLabel("Link copied");
  }
  return (
    <div className="action-bar">
      <p className="chain-status"><span className="chain-dot is-sealed" />Run {runId.padStart(3, "0")} complete on <b>{config.chainId}</b></p>
      {result?.ranked && result.rank > 0 && <p className="epilogue-rank">Rank {result.rank} on <a href={`/w/${world.id}#board`}>{world.name}</a>.</p>}
      {unranked && best && result && (best.lobby !== result.lobby || best.runId !== runId) && (
        <p className="epilogue-rank">
          {best.lobby === result.lobby
            ? <>Your crew's best in this tier and clue mode is <a href={`/w/${world.id}/run/${best.runId}`}>run {best.runId.padStart(3, "0")}</a>. Only that run is on the board.</>
            : <>Your crew's best in this tier and clue mode is a run from an earlier {world.name} Lobby. Only that run is on the board.</>}
        </p>
      )}
      {unranked && best && result && best.lobby === result.lobby && best.runId === runId && <p className="epilogue-rank">This result is outside the current top 100 for its tier and clue mode.</p>}
      <div className="action-buttons">
        <a className="quiet-button" href={`/w/${world.id}`}>Start a new run</a>
        <button type="button" className="flame-button" onClick={() => { void share(); }}><span>{label || "Share this run"}</span></button>
      </div>
    </div>
  );
}

function DirectoryError({ message }: { message: string }) {
  return (
    <main className="plain-page">
      <div className="plain-card">
        <h1>The directory could not be read</h1>
        <p role="alert">{message}</p>
        <p><a href="/">Relay Worlds</a></p>
      </div>
    </main>
  );
}

function Reading({ config }: { config: AppConfig }) {
  useHealth(config);
  return (
    <main className="plain-page">
      <div className="plain-card">
        <h1>Reading the directory…</h1>
      </div>
    </main>
  );
}

/**
 * A bank proposal dies when the next floor's code is tried. The realm drops it quietly,
 * so the page says why the banner went away.
 */
function useBankLapse(progress: Progress): string {
  const proposed = useRef<{ run: string; floor: number } | null>(null);
  const [note, setNote] = useState("");
  useEffect(() => {
    const floor = progress.floors[progress.floor - 1];
    if (progress.bank.seat) {
      proposed.current = { run: progress.runId, floor: progress.floor };
      setNote("");
      return;
    }
    const was = proposed.current;
    proposed.current = null;
    if (!was || was.run !== progress.runId || progress.stage === "finale" || progress.stage === "complete" || progress.stage === "guest") return;
    if (progress.banked > 0) return;
    if (floor && (floor.missCode > 0 || floor.codeHeight > 0)) {
      setNote(`The bank lapsed: floor ${was.floor}'s code was tried before the bank was confirmed.`);
    }
  }, [progress]);
  return note;
}
