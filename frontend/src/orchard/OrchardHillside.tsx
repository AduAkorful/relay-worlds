// Orchard's hillside: the scene, the almanac, the pouch and the season log. The chain decides
// every planting; this page draws what a read shows, works out what a planting would do before
// it is signed, and shows a planted tree only once a read has it.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent } from "react";
import type { AppConfig } from "../config";
import type { GuestRoom } from "../chain/directory";
import { parseHillside, type Hillside, type Tree, type Weather } from "../chain/orchard";
import { endingOf, SeasonEndOverlay, type SeasonEnding } from "./SeasonEnd";
import type { Progress } from "../chain/progress";
import { orchardPaths } from "../chain/rooms";
import { sendWithSession } from "../session/chain";
import { orchardScope } from "../session/scope";
import { useSession } from "../session/useSession";
import { ReadySession } from "../ui/ReadySession";
import { Chronicle, GameFrame, GameStatus, PlayerBar } from "../ui/GameFrame";
import { PlayerName } from "../ui/PlayerName";
import { realmLink, transactionLink } from "../gno";
import { useEnteredGuests } from "../chain/catalog";
import { layoutHillside } from "./layout";
import { preview, yields } from "./rules";
import { previewLines, TREE_RULE } from "./explain";
import { sceneMarkup, TREE_NAME, WEATHER_NAME, YEAR } from "./scene";
import { TreeFigure, yearPart } from "./trees";
import type { TxSheet } from "../ui/SigningSheet";
import { browserAdena, sendCall } from "../wallet/adena";
import { hasOutstanding, remember, usePending } from "../wallet/watch";
import { cue, effect, touch, useScore } from "../sound/sound";
import { orchardState } from "../sound/states";

type Props = {
  config: AppConfig;
  worldId: string;
  lobby: string;
  progress: Progress;
  address: string;
  nodeDown: boolean;
  height: string;
  onConnect: () => void;
  onSheet: (sheet: TxSheet | null) => void;
  guests: GuestRoom[];
  /** An ended run whose result the record does not have yet. The door writes it. */
  needsResult?: boolean;
  /**
   * Practice on one screen: the hillside comes from the page, and plantings go to `plant`,
   * which returns the realm's refusal or "". Nothing is signed, and the chain-only parts are hidden.
   */
  practice?: { hillside: Hillside; plant: (packet: number, mound: number) => string };
};

/** Blocks left in the hillside's budget, from the run's budget and the newest block height. */
export function budgetLeft(progress: Progress, height: string): number | null {
  const { start, length } = progress.budget;
  if (length <= 0 || start <= 0 || !/^\d+$/.test(height) || height.length > 15) return null;
  return start + length - Number(height);
}

/** True while the element is narrower than `below` pixels. */
function useNarrow(ref: React.RefObject<HTMLDivElement | null>, below: number): boolean {
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setNarrow(el.clientWidth > 0 && el.clientWidth < below);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, below]);
  return narrow;
}

export function OrchardHillside({ config, worldId, lobby, progress, address, nodeDown, height, onConnect, onSheet, guests, needsResult = false, practice }: Props) {
  const paths = useMemo(() => orchardPaths(lobby), [lobby]);
  const run = progress.runId;
  const detail = progress.floors[0]?.detail ?? "";
  const parsed = useMemo(() => {
    try {
      return { hillside: detail ? parseHillside(detail) : null, error: "" };
    } catch (error) {
      return { hillside: null, error: error instanceof Error ? error.message : "The hillside could not be read." };
    }
  }, [detail]);
  const h = practice ? practice.hillside : parsed.hillside;
  // In practice the screen plays whichever seat plants next.
  const seat: "a" | "b" | "" = practice ? practice.hillside.seat || "a" : !address ? "" : address === progress.seats.a ? "a" : address === progress.seats.b ? "b" : "";
  const sceneBox = useRef<HTMLDivElement>(null);
  // The tall drawing is for phones; beside a panel and the rail the stage keeps the wide one.
  const portrait = useNarrow(sceneBox, 500);
  // Below this the frame puts its panel under the hillside, so the planting box docks under the scene instead.
  const frameBox = useRef<HTMLDivElement>(null);
  const docked = useNarrow(frameBox, 821);
  // The drawing depends only on the lattice, which never changes during a run, so a new read keeps it.
  const lattice = h ? `${h.cols}x${h.rows}|${h.stream.join("")}|${h.mounds.map((m) => `${m.slot}.${m.nudge}`).join(",")}` : "";
  const layout = useMemo(() => (h ? layoutHillside(h, Number(run), progress.tier, portrait) : null), [lattice, run, progress.tier, portrait]); // eslint-disable-line react-hooks/exhaustive-deps
  const reduced = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const txState = usePending(config, address);
  const scope = useMemo(() => (practice || !paths ? null : orchardScope(paths)), [practice, paths]);
  const keyed = useSession(config, seat ? address : "", scope);
  const entered = useEnteredGuests(config, guests, lobby, run, progress.stage === "guest" || progress.stage === "complete", txState?.stage);

  const [packet, setPacket] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [pending, setPending] = useState<{ mound: number; tree: Tree; turn: number } | null>(null);
  const [problem, setProblem] = useState("");
  const [focusSeason, setFocusSeason] = useState<number | null>(null);
  // An almanac season tapped to pin its patch on the ground; on a finished hillside, the season the replay is stepped to.
  // A season pointed at in the almanac wins.
  const [pin, setPin] = useState<number | null>(null);
  const [fresh, setFresh] = useState<number[]>([]);
  // What the newest read changed, played over the hillside: the weather on its patch, each tree's change, the basket's count.
  const [ending, setEnding] = useState<SeasonEnding | null>(null);
  const last = useRef<Hillside | null>(null);
  // The ending clears on its own timer. Tying it to the effect's cleanup let a read that landed
  // within it cancel the timer and leave the weather on screen.
  const endTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (endTimer.current) clearTimeout(endTimer.current); }, []);

  // A new read: grow in the trees it adds, flash the weather it reports, and drop a pending tree it shows.
  useEffect(() => {
    if (!h) return;
    const prev = last.current;
    last.current = h;
    if (pending && h.turn > pending.turn) setPending(null);
    if (!prev || h.turn <= prev.turn) return;
    const grown = h.mounds.map((m, i) => (m.tree !== "" && prev.mounds[i]?.tree === "" ? i : -1)).filter((i) => i >= 0);
    setFresh(grown);
    // The planting's own phrase, the weather at the season's end, the harvest, and the bell for this seat's turn.
    const planted = grown.length ? h.mounds[grown[grown.length - 1]!]!.tree : "";
    if (planted) cue(`plant-${planted}`);
    if (h.reports.length > prev.reports.length) {
      const weather = h.almanac[h.reports.length - 1]?.weather ?? "fair";
      if (weather === "frost") cue("frost"); else effect(weather);
      if (h.seat) cue("season");
    }
    if (!h.seat && prev.seat) cue("harvest");
    else if (!practice && seat && h.seat === seat && prev.seat !== seat) cue("turn");
    const next = endingOf(prev, h, Date.now());
    if (next) {
      setEnding(next);
      if (endTimer.current) clearTimeout(endTimer.current);
      endTimer.current = setTimeout(() => { endTimer.current = null; setEnding(null); }, next.weather && next.weather !== "fair" ? 3400 : 2600);
    }
  }, [h]); // eslint-disable-line react-hooks/exhaustive-deps

  // A refused or abandoned planting takes its ghost tree away.
  useEffect(() => {
    if (pending && (txState?.stage === "failed" || txState?.stage === "rejected")) setPending(null);
  }, [txState, pending]);

  useScore("orchard", h ? orchardState(h) : "spring", 1);

  if (!h || !layout || (!paths && !practice)) {
    return <p className="room-line" role="alert">{parsed.error || "The hillside could not be read."}</p>;
  }
  const hillside = h;
  const lay = layout;
  const pathsOk = paths ?? { hillside: "", vault: "" };
  const stage = practice ? (hillside.seat ? "orchard" : "complete") : progress.stage;
  const myTurn = seat !== "" && hillside.seat === seat && stage === "orchard";
  const pouch = seat ? hillside.hands[seat] : [];
  const tree = packet !== null ? pouch[packet] ?? null : null;
  const plantable = myTurn && !pending && !nodeDown;
  const pickedOk = picked !== null && hillside.mounds[picked]?.tree === "" ? picked : null;
  const look = tree && pickedOk !== null ? preview(hillside, tree, pickedOk) : null;
  const trialGrown = tree && pickedOk !== null ? yields(hillside.mounds.map((m, i) => (i === pickedOk ? { ...m, tree } : m))) : null;
  const left = practice ? null : budgetLeft(progress, height);
  const done = stage !== "orchard";
  const seasons = hillside.reports.length;
  const nowSeason = Math.min(7, Math.floor(hillside.turn / 2));
  const shownSeason = focusSeason ?? pin;
  const markup = sceneMarkup({
    hillside, layout: lay, plantable, picked: pickedOk, reduced, fresh, focusSeason: shownSeason,
    trial: tree && pickedOk !== null && trialGrown ? { mound: pickedOk, tree, grown: trialGrown.map((v) => Math.max(0, v)) } : null,
    pending: pending ? { mound: pending.mound, tree: pending.tree } : null,
  });

  function pickMound(target: EventTarget | null) {
    const el = (target as Element | null)?.closest?.("[data-mound]");
    if (!el || !plantable) return;
    const i = Number(el.getAttribute("data-mound"));
    if (!Number.isInteger(i) || hillside.mounds[i]?.tree !== "") return;
    setProblem("");
    if (i !== picked) touch("earth");
    setPicked(i === picked ? null : i);
  }
  function onSceneKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    pickMound(event.target);
  }

  function plant() {
    if (!tree || pickedOk === null || packet === null) return;
    const mound = pickedOk, pack = packet, kind = tree;
    if (practice) {
      const refusal = practice.plant(pack, mound);
      if (refusal) { setProblem(refusal); return; }
      setPicked(null);
      setPacket(null);
      return;
    }
    const args = [run, String(pack), String(mound)];
    const fallback = transactionLink(config, pathsOk.hillside, "Plant", { runID: run, packet: String(pack), mound: String(mound) });
    const facts: [string, string][] = [["Run", run], ["Season", `${hillside.season} of 8`], ["Plant", TREE_NAME[kind]], ["On", moundName(hillside, mound)]];
    if (look) facts.push(["Harvest", look.weather ? `${look.before} → ${look.planted}, then ${look.weather.harvest} after the weather` : `${look.before} → ${look.planted}`]);
    const send = async () => {
      const client = browserAdena();
      if (!client) { onConnect(); return; }
      if (hasOutstanding(config, address, pathsOk.hillside, run, "Plant")) { onSheet(null); setProblem("This planting already has a transaction awaiting confirmation."); return; }
      onSheet({ stage: "confirm", title: "Plant this tree", facts, busy: true, fallback, onSign: () => undefined });
      try {
        const result = await sendCall(client, config.chainId, address, pathsOk.hillside, "Plant", args);
        if (result.kind === "sent") {
          remember(config, { hash: result.hash, kind: "move", action: "Plant", worldId, target: pathsOk.hillside, address, runId: run });
          setPending({ mound, tree: kind, turn: hillside.turn });
          setPicked(null);
          setPacket(null);
          onSheet(null);
        } else if (result.kind === "rejected") onSheet({ stage: "rejected" });
        else onSheet({ stage: "failed", message: result.kind === "failed" ? result.message : "Adena could not sign.", fallback });
      } catch (error) {
        onSheet({ stage: "failed", message: error instanceof Error ? error.message : "Adena could not sign.", fallback });
      }
    };
    if (keyedReady(pathsOk.hillside)) {
      const sendKeyed = async () => {
        onSheet(null);
        setPending({ mound, tree: kind, turn: hillside.turn });
        setPicked(null);
        setPacket(null);
        if (!(await withKey(pathsOk.hillside, "Plant", args))) setPending(null);
      };
      onSheet({ stage: "confirm", title: "Plant this tree", facts, busy: false, fallback, signLabel: "Sign with the session key", onSign: () => { void sendKeyed(); } });
      return;
    }
    onSheet({ stage: "confirm", title: "Plant this tree", facts, busy: false, fallback, onSign: () => { void send(); } });
  }

  /** Whether this browser's session key is ready and allowed to call `pkg`. */
  function keyedReady(pkg: string): boolean {
    return keyed.session.status === "ready" && !!keyed.session.key && !!scope?.paths.includes(pkg);
  }

  /** Signs with the session key and waits for the block. No wallet popup. */
  async function withKey(pkg: string, func: string, args: string[]): Promise<boolean> {
    const key = keyed.session.key;
    if (!key || !scope) return false;
    setProblem("");
    try {
      const result = await sendWithSession(config, address, key, pkg, func, args, scope.gas);
      void keyed.refresh();
      if (result.ok) return true;
      setProblem(result.message);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "The session key could not send the move.");
    }
    return false;
  }

  function signMain(pkg: string, func: string, args: string[], title: string, facts: [string, string][], form: Record<string, string>) {
    const fallback = transactionLink(config, pkg, func, form);
    if (keyedReady(pkg)) {
      onSheet({ stage: "confirm", title, facts, busy: false, fallback, signLabel: "Sign with the session key", onSign: () => { onSheet(null); void withKey(pkg, func, args); } });
      return;
    }
    const send = async () => {
      const client = browserAdena();
      if (!client) { onConnect(); return; }
      if (hasOutstanding(config, address, pkg, run, func)) { onSheet(null); setProblem("This step already has a transaction awaiting confirmation."); return; }
      onSheet({ stage: "confirm", title, facts, busy: true, fallback, onSign: () => undefined });
      try {
        const result = await sendCall(client, config.chainId, address, pkg, func, args);
        if (result.kind === "sent") {
          remember(config, { hash: result.hash, kind: "move", action: func, worldId, target: pkg, address, runId: run });
          onSheet(null);
        } else if (result.kind === "rejected") onSheet({ stage: "rejected" });
        else onSheet({ stage: "failed", message: result.kind === "failed" ? result.message : "Adena could not sign.", fallback });
      } catch (error) {
        onSheet({ stage: "failed", message: error instanceof Error ? error.message : "Adena could not sign.", fallback });
      }
    };
    onSheet({ stage: "confirm", title, facts, busy: false, fallback, onSign: () => { void send(); } });
  }

  const seatName = { a: "Player A", b: "Player B" } as const;
  const planter = hillside.seat ? seatName[hillside.seat] : "";
  const viewer: "a" | "b" = seat || "a";
  const status = practice && hillside.seat !== ""
    ? { title: `${planter} plants now.`, note: `${planter}'s pouch is in the planting box.` }
    : stage === "ended"
    ? { title: "The block budget ran out.", note: `The harvest stopped at ${hillside.harvest}.`, tone: "over" as const }
    : hillside.seat === ""
      ? { title: `The harvest is in: ${hillside.harvest}.`, tone: "good" as const }
      : myTurn
        ? { title: pending ? "Your tree is on its way to the chain." : "Your turn to plant.", note: pending ? "It grows in when a read shows it." : "Choose a seed packet, then an empty mound." }
        : { title: `${planter} plants now.`, note: seat ? "Your pouch waits for your turn." : "You're watching." };
  const budgetNote = left !== null && stage === "orchard" ? (left > 0 ? `${left} blocks left in the budget.` : "The block budget has passed.") : "";

  function bar(side: "a" | "b") {
    const turn = stage === "orchard" && hillside.seat === side;
    const name = practice ? seatName[side] : progress.seats[side] ? <PlayerName address={progress.seats[side]} /> : seatName[side];
    return (
      <PlayerBar
        mark={<span className="orchard-seat">{side.toUpperCase()}</span>}
        name={name}
        role={practice ? (turn ? "Plants now" : stage === "orchard" ? "Plants after" : "") : <>{seatName[side]}{seat === side ? " · you" : ""}</>}
        turn={turn}
        you={seat === side && !practice}
        held={stage === "orchard" ? (
          <span className="orchard-held" aria-label={`${seatName[side]}'s pouch: ${hillside.hands[side].map((kind) => TREE_NAME[kind]).join(", ")}`}>
            {hillside.hands[side].map((kind, i) => <TreeFigure key={`${i}-${kind}`} kind={kind} size={22} grown={kind === "hive" ? 0 : 2} />)}
          </span>
        ) : null}
        end={turn ? <span className="game-tag">{seat === side ? "Your move" : "To plant"}</span> : null}
      />
    );
  }

  // The pouch, the preview and the Plant button: beside the hillside on a wide screen, docked under it on a narrow one.
  const planting = seat && stage === "orchard" ? (
    <section className={`orchard-planting${docked ? " is-docked" : ""}`} aria-label="Planting">
      <div className="orchard-pouch" role="radiogroup" aria-label={practice ? `${planter}'s seed pouch` : "Your seed pouch"}>
        {pouch.map((kind, i) => (
          <button
            key={`${i}-${kind}`}
            type="button"
            role="radio"
            aria-checked={packet === i}
            className={`orchard-packet${packet === i ? " is-chosen" : ""}`}
            disabled={!myTurn || !!pending}
            onClick={() => { setProblem(""); if (packet !== i) touch("page"); setPacket(packet === i ? null : i); }}
          >
            <TreeFigure kind={kind} size={34} grown={kind === "hive" ? 0 : 2} />
            <span className="orchard-packet-name">{TREE_NAME[kind]}</span>
            <small className="orchard-packet-rule">{TREE_RULE[kind]}</small>
          </button>
        ))}
      </div>
      {myTurn && !pending && (
        <div className="orchard-preview" aria-live="polite">
          {!tree && <p className="half-note">Choose a seed packet, then an empty mound.</p>}
          {tree && pickedOk === null && <p className="half-note"><b>{TREE_NAME[tree]}:</b> {TREE_RULE[tree].toLowerCase()} Now choose an empty mound for it.</p>}
          {tree && pickedOk !== null && look && (
            <>
              <ul>{previewLines(hillside, tree, pickedOk, look).map((line, i) => <li key={i}>{line}</li>)}</ul>
              <button className="flame-button" type="button" disabled={nodeDown} onClick={plant}>Plant the {TREE_NAME[tree].toLowerCase()}</button>
              {!practice && <p className="fallback-note">Or plant on <a href={transactionLink(config, pathsOk.hillside, "Plant", { runID: run, packet: String(packet), mound: String(pickedOk) })}>gnoweb</a>.</p>}
            </>
          )}
        </div>
      )}
      {problem && <p className="field-error" role="alert">{problem}</p>}
    </section>
  ) : null;

  const stageView = (
    <div className="orchard-stage">
      <div className="orchard-almanac" role="list" aria-label="The almanac">
        {hillside.almanac.map((w, k) => {
          const now = stage === "orchard" && k === nowSeason;
          const past = k < hillside.reports.length;
          // A finished hillside steps through the seasons it played; a live one pins any season's patch.
          const pinnable = !done || past;
          return (
            <button
              key={k}
              type="button"
              role="listitem"
              className={`orchard-season is-${w.weather}${now ? " is-now" : ""}${past ? " is-past" : ""}${pin === k ? " is-pinned" : ""}`}
              aria-current={now ? "true" : undefined}
              aria-label={`Season ${k + 1}, ${YEAR[yearPart(k + 1)]}: ${WEATHER_NAME[w.weather]}${w.place ? ` at ${w.place}` : ""}${past ? ". " + hillside.reports[k] : ""}`}
              onMouseEnter={() => setFocusSeason(k)}
              onMouseLeave={() => setFocusSeason(null)}
              onFocus={() => setFocusSeason(k)}
              onBlur={() => setFocusSeason(null)}
              onClick={pinnable ? () => setPin(pin === k ? null : k) : undefined}
              aria-pressed={pinnable ? pin === k : undefined}
            >
              <WeatherIcon weather={w.weather} />
              <span className="orchard-season-n">{k + 1}</span>
              <span className="orchard-season-name">{w.weather === "fair" ? "Fair" : WEATHER_NAME[w.weather]}</span>
              {w.place && <small>{w.place}</small>}
            </button>
          );
        })}
      </div>

      {done && seasons > 0 && (
        <div className="orchard-replay" aria-label="Step through the seasons">
          <button className="quiet-button" type="button" disabled={pin === 0} onClick={() => setPin(pin === null || pin >= seasons ? seasons - 1 : pin - 1)}>‹ Earlier</button>
          <p aria-live="polite">{pin === null || pin >= seasons
            ? <>The whole garden. Step through the seasons to see where each weather struck.</>
            : <><b>Season {pin + 1} · {YEAR[yearPart(pin + 1)]}</b> {hillside.reports[pin]}</>}</p>
          <button className="quiet-button" type="button" disabled={pin === seasons - 1} onClick={() => setPin(pin === null || pin >= seasons ? 0 : pin + 1)}>Later ›</button>
          {pin !== null && <button className="quiet-button" type="button" onClick={() => setPin(null)}>The whole garden</button>}
        </div>
      )}

      <div ref={sceneBox} className={`orchard-scene-box${portrait ? " is-portrait" : ""}${plantable && tree ? " is-planting" : ""}`}>
        <div
          className="orchard-scene"
          onClick={(event: MouseEvent<HTMLDivElement>) => pickMound(event.target)}
          onKeyDown={onSceneKey}
          dangerouslySetInnerHTML={{ __html: markup }}
        />
        <SeasonEndOverlay hillside={hillside} layout={lay} ending={ending} strong={shownSeason ?? (done ? null : nowSeason)} reduced={reduced} />
      </div>
      {docked && planting}
    </div>
  );

  const season = Math.min(8, Math.floor(hillside.turn / 2) + 1);
  return (
    <div className="orchard-hill" ref={frameBox}>
      <GameFrame
        className="orchard-table"
        before={scope && seat && (stage === "orchard" || stage === "finale") ? (
          <ReadySession config={config} scope={scope} session={keyed.session} nodeDown={nodeDown} onRegister={keyed.register} onForget={keyed.forget} onSheet={onSheet} onConnect={onConnect} />
        ) : null}
        top={bar(viewer === "a" ? "b" : "a")}
        bottom={bar(viewer)}
        stage={stageView}
        panelLabel="The hillside"
        panel={<>
          <GameStatus title={status.title} note={[status.note, budgetNote].filter(Boolean).join(" ") || undefined} tone={status.tone} />
          {!docked && planting}
          <section className="game-box" aria-label="The year">
            <h3>{stage === "orchard" ? `Season ${season} of 8 · ${YEAR[yearPart(season)]}` : "The year is over"}</h3>
            <dl className="orchard-facts">
              <div><dt>Harvest</dt><dd>{hillside.harvest}</dd></div>
              <div><dt>In the bag</dt><dd>{hillside.bag}</dd></div>
              {left !== null && stage === "orchard" && <div><dt>Budget</dt><dd>{left > 0 ? `${left} blocks` : "passed"}</dd></div>}
            </dl>
          </section>
          {seat && stage === "orchard" && left !== null && left <= 0 && (
            <div className="game-actions">
              <button className="quiet-button" type="button" disabled={nodeDown} onClick={() => signMain(pathsOk.hillside, "Settle", [run, ""], "Record the end", [["Run", run], ["Reason", "The block budget has passed."]], { runID: run, reason: "" })}>Record the end</button>
            </div>
          )}
          {!practice && seat && needsResult && (
            <div className="game-actions">
              <button className="flame-button" type="button" disabled={nodeDown} onClick={() => signMain(pathsOk.vault, "OpenVault", [run], "Record the ending", [["Run", run], ["Harvest", String(hillside.harvest)]], { runID: run })}>Record the ending in the book</button>
              <p className="half-note">Either of you can record it. An ended run stays off the board.</p>
            </div>
          )}
          {!practice && seat && stage === "finale" && (
            <div className="game-actions">
              <button className="flame-button" type="button" disabled={nodeDown} onClick={() => signMain(pathsOk.vault, "OpenVault", [run], "Record the harvest", [["Run", run], ["Harvest", String(hillside.harvest)]], { runID: run })}>Record the harvest</button>
              <p className="half-note">Either of you can record it. It writes your harvest in the book.</p>
            </div>
          )}
          {!practice && seat && (stage === "guest" || stage === "complete") && guests.some((guest) => !entered.has(guest.path)) && (
            <div className="game-actions">
              {guests.filter((guest) => !entered.has(guest.path)).map((guest) => (
                <button key={guest.path} className="flame-button" type="button" disabled={nodeDown} onClick={() => signMain(guest.path, "Enter", [lobby, run], "Enter the guest room", [["Run", run], ["Room", guest.title || guest.path], ["Publisher", guest.path.split("/")[2] ?? ""], ["Target", guest.path]], { lobby, runID: run })}>Enter {guest.title || "the guest room"}</button>
              ))}
            </div>
          )}
          {problem && !planting && <p className="field-error" role="alert">{problem}</p>}
          <Chronicle items={hillside.reports.map((report, k) => ({ key: String(k), text: `Season ${k + 1}: ${report}` })).reverse()} limit={8} />
          {!practice && <p><a className="fallback-link" href={realmLink(config, pathsOk.hillside, run)}>The hillside on gnoweb</a></p>}
        </>}
      />
    </div>
  );
}

/** A mound in words, for the confirm sheet. */
function moundName(h: Hillside, i: number): string {
  const m = h.mounds[i]!;
  const col = (m.slot % h.cols) + 1, row = Math.floor(m.slot / h.cols) + 1;
  return `Mound ${i + 1} (row ${row}, column ${col})${m.wet && !m.dried ? ", by the stream" : ""}`;
}

function WeatherIcon({ weather }: { weather: Weather }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      {weather === "fair" && <><circle cx="12" cy="12" r="5" fill="#f2c14e" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" stroke="#e0aa2e" strokeWidth="2" strokeLinecap="round" /></>}
      {weather === "frost" && <path d="M12 2v20M3.3 7l17.4 10M3.3 17l17.4-10M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5" stroke="#4fa3d6" strokeWidth="2" fill="none" strokeLinecap="round" />}
      {weather === "flood" && <path d="M2 8q2.5-3 5 0t5 0t5 0t5 0M2 13q2.5-3 5 0t5 0t5 0t5 0M2 18q2.5-3 5 0t5 0t5 0t5 0" stroke="#2f7fb0" strokeWidth="2" fill="none" strokeLinecap="round" />}
      {weather === "drought" && <><circle cx="12" cy="9" r="5" fill="#e3a43a" /><path d="M3 20h18M7 20l2-3M14 20l1.5-3 1.5 3" stroke="#a87a3c" strokeWidth="1.8" fill="none" strokeLinecap="round" /></>}
    </svg>
  );
}
