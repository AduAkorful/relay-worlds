// The run page's room: the world's game, or the floor and its proof for a spectator, then the ending.
import { useEffect, useRef, useState } from "react";
import { Epigraph } from "../../ui/Epigraph";
import { useGuestRooms } from "../../chain/catalog";
import type { FloorRecord, Progress } from "../../chain/progress";
import { failureSentence, pairBestExpression, pairBestRun, type RunResult } from "../../chain/record";
import type { AppConfig } from "../../config";
import { gnoQuote, queryString, realmLink, realmPathLink } from "../../gno";
import { shareLink } from "../../share/share";
import { ReplayText } from "../../ui/ClueView";
import { RoomHeading, roomNumeral } from "../../ui/RoomHeading";
import { readTiers, type TierRow } from "../../chain/tiers";
import type { TxSheet } from "../../ui/SigningSheet";
import { AcceptRun } from "../AcceptRun";
import type { GuestRoom } from "../../chain/directory";
import { DuelHall } from "../../duel/DuelHall";
import { OrchardHillside } from "../../orchard/OrchardHillside";
import { PlayFloor } from "../../lantern/PlayFloor";
import type { World } from "../../worlds/types";

export function SpectatorRoom({ config, world, worldId, runId, hub, lobby, record, progress, replay, head, result, resultMissing, resultText, sealed, current, height, address, nodeDown, onConnect, onSheet }: {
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
  const viewer = !address ? "" : address === progress.seats.a ? "a" : address === progress.seats.b ? "b" : "";
  const won = viewer ? world.finale.won : world.finale.watched ?? world.finale.won;
  const title = progress.stage === "ended"
    ? world.finale.ended ? <>{world.finale.ended[0]}<em>{world.finale.ended[1]}</em></> : "The run ended"
    : progress.stage === "complete"
      ? <>{won[0]}<em>{won[1]}</em></>
      : room?.type === "invitation" && viewer !== "b"
        ? <>Waiting for <em>Player B.</em></>
        : room
          ? <RoomHeading parts={room.heading} count={tier?.switches[progress.floor - 1]} />
          : "This run";
  const showDoor = current === "finale" || current === "guest" || current === "complete";
  const budget = budgetLine(progress, height);
  const solved = progress.floors.some((floor) => floor.codeHeight > 0 || floor.sequenceHeight > 0);
  const seat = !address ? "" : address === progress.seats.a ? "a" : address === progress.seats.b ? "b" : "";
  const finished = progress.stage === "guest" || progress.stage === "complete";
  const rooms = useGuestRooms(config, finished ? worldId : "");
  const approved = (rooms ?? []).filter((room) => config.reviewedGuestPaths?.includes(room.path));
  const needsResult = progress.stage === "ended" && resultMissing;
  const isDuel = world.kind === "duel";
  // A world with its own game screen (the Duel's hall, Orchard's hillside) draws its own room.
  const isGame = !!world.kind;
  const playing = !isGame && seat !== "" && (progress.stage === "code" || progress.stage === "sequence" || progress.stage === "finale" || finished || needsResult);
  // A member at a Lantern floor sees the descent, tries and hints in the table's side panel.
  const atTable = playing && (progress.stage === "code" || progress.stage === "sequence");

  return (
    <section className="room" aria-labelledby="room-title">
      <div className="room-header">
        {!isGame && !atTable && progress.floors.length > 0 && <FloorLadder worldId={worldId} runId={runId} progress={progress} />}
        {room && <p className="room-kicker">Room {roomNumeral(roomIndex)} · {room.place}</p>}
        <h1 id="room-title" className="room-title">{title}</h1>
        <Epigraph className="epigraph--room" line={progress.stage === "ended" ? world.finale.endedEpigraph : finished ? world.finale.wonEpigraph : room?.epigraph} />
        <div className="room-meta">
          {(progress.stage === "code" || progress.stage === "sequence") && (
            <>
              {!atTable && progress.triesLeft !== null && <p className="tries-count">{progress.triesLeft} tries left</p>}
              {!atTable && progress.hintLevel > 0 && <p className="hint-text">Hint level {progress.hintLevel}</p>}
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
            key={`${lobby}/${runId}/${seat}`}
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
            ? <>This crew's best in this tier and clue mode is <a href={`/w/${world.id}/run/${best.runId}`}>run {best.runId.padStart(3, "0")}</a>. Only that run is on the board.</>
            : <>This crew's best in this tier and clue mode is a run from an earlier {world.name} Lobby. Only that run is on the board.</>}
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
