// Orchard's hillside: the scene, the almanac, the pouch and the season log. The chain decides
// every planting; this page draws what a read shows, works out what a planting would do before
// it is signed, and shows a planted tree only once a read has it.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent } from "react";
import type { AppConfig } from "../config";
import type { GuestRoom } from "../chain/directory";
import { parseHillside, type Hillside, type Tree, type Weather } from "../chain/orchard";
import type { Progress } from "../chain/progress";
import { orchardPaths } from "../chain/rooms";
import { gnoQuote, queryString, realmLink, transactionLink } from "../gno";
import { layoutHillside } from "../orchard/layout";
import { preview, yields, type Preview } from "../orchard/rules";
import { sceneMarkup, TREE_NAME, WEATHER_NAME, YEAR } from "../orchard/scene";
import { TreeFigure, yearPart } from "../orchard/trees";
import type { TxSheet } from "../ui/SigningSheet";
import { browserAdena, sendCall } from "../wallet/adena";
import { hasOutstanding, remember, usePending } from "../wallet/watch";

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
};

const UNIT: Record<Tree, [string, string]> = { apple: ["apple", "apples"], cherry: ["cherry", "cherries"], pine: ["cone", "cones"], hive: ["", ""] };

/** What a tree yields, in words: "3 apples", or for a hive what it does instead. */
export function yieldWords(tree: Tree, n: number): string {
  if (tree === "hive") return "nothing itself";
  return `${n} ${UNIT[tree][n === 1 ? 0 : 1]}`;
}

/** The preview in sentences, for the panel and the confirm sheet. Arithmetic on the read; the next read counts. */
export function previewLines(h: Hillside, tree: Tree, p: Preview): string[] {
  const lines = [`${TREE_NAME[tree]} here grows ${yieldWords(tree, p.grows)}.`];
  for (const n of p.neighbours) {
    const kind = h.mounds[n.mound]!.tree as Tree;
    lines.push(`The ${TREE_NAME[kind].toLowerCase()} next to it ${n.change > 0 ? "gains" : "loses"} ${Math.abs(n.change)}.`);
  }
  lines.push(`Harvest ${p.before} → ${p.planted}.`);
  if (p.weather) lines.push(`Then this season's weather: ${p.weather.report} Harvest ${p.weather.harvest}.`);
  return lines;
}

/** Blocks left in the hillside's budget, from the run's budget and the newest block height. */
export function budgetLeft(progress: Progress, height: string): number | null {
  const { start, length } = progress.budget;
  if (length <= 0 || start <= 0 || !/^\d+$/.test(height) || height.length > 15) return null;
  return start + length - Number(height);
}

/** The guest rooms this run has entered. Entry is per run, so it is read again after each confirmed transaction. */
function useEntered(config: AppConfig, guests: GuestRoom[], lobby: string, run: string, watch: boolean, confirmed: boolean): Set<string> {
  const [entered, setEntered] = useState<Set<string>>(new Set());
  const paths = guests.map((guest) => guest.path).join(" ");
  useEffect(() => {
    if (!watch || !paths) return;
    const controller = new AbortController();
    void (async () => {
      const done = new Set<string>();
      for (const path of paths.split(" ")) {
        try {
          if (await queryString(config, `${path}.Epilogue(${gnoQuote(lobby)}, ${run})`, controller.signal)) done.add(path);
        } catch {
          // An unreadable room keeps its button.
        }
      }
      if (!controller.signal.aborted) setEntered(done);
    })();
    return () => controller.abort();
  }, [config, paths, lobby, run, watch, confirmed]);
  return entered;
}

function usePortrait(ref: React.RefObject<HTMLDivElement | null>): boolean {
  const [portrait, setPortrait] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setPortrait(el.clientWidth > 0 && el.clientWidth < 640);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return portrait;
}

export function OrchardHillside({ config, worldId, lobby, progress, address, nodeDown, height, onConnect, onSheet, guests, needsResult = false }: Props) {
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
  const h = parsed.hillside;
  const seat: "a" | "b" | "" = address === progress.seats.a ? "a" : address === progress.seats.b ? "b" : "";
  const sceneBox = useRef<HTMLDivElement>(null);
  const portrait = usePortrait(sceneBox);
  // The drawing depends only on the lattice, which never changes during a run, so a new read keeps it.
  const lattice = h ? `${h.cols}x${h.rows}|${h.stream.join("")}|${h.mounds.map((m) => `${m.slot}.${m.nudge}`).join(",")}` : "";
  const layout = useMemo(() => (h ? layoutHillside(h, Number(run), progress.tier, portrait) : null), [lattice, run, progress.tier, portrait]); // eslint-disable-line react-hooks/exhaustive-deps
  const reduced = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const txState = usePending(config, address);
  const entered = useEntered(config, guests, lobby, run, progress.stage === "guest" || progress.stage === "complete", txState?.stage === "confirmed");

  const [packet, setPacket] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [pending, setPending] = useState<{ mound: number; tree: Tree; turn: number } | null>(null);
  const [problem, setProblem] = useState("");
  const [focusSeason, setFocusSeason] = useState<number | null>(null);
  // On a finished hillside, the season the replay is stepped to. A season pointed at in the almanac wins.
  const [step, setStep] = useState<number | null>(null);
  const [fresh, setFresh] = useState<number[]>([]);
  const [flash, setFlash] = useState<Weather | null>(null);
  const last = useRef<Hillside | null>(null);

  // A new read: grow in the trees it adds, flash the weather it reports, and drop a pending tree it shows.
  useEffect(() => {
    if (!h) return;
    const prev = last.current;
    last.current = h;
    if (pending && h.turn > pending.turn) setPending(null);
    if (!prev || h.turn <= prev.turn) return;
    setFresh(h.mounds.map((m, i) => (m.tree !== "" && prev.mounds[i]?.tree === "" ? i : -1)).filter((i) => i >= 0));
    if (h.reports.length > prev.reports.length) {
      const struck = h.almanac[h.reports.length - 1]?.weather ?? null;
      setFlash(struck);
      const timer = setTimeout(() => setFlash(null), 1900);
      return () => clearTimeout(timer);
    }
  }, [h]); // eslint-disable-line react-hooks/exhaustive-deps

  // A refused or abandoned planting takes its ghost tree away.
  useEffect(() => {
    if (pending && (txState?.stage === "failed" || txState?.stage === "rejected")) setPending(null);
  }, [txState, pending]);

  if (!h || !layout || !paths) {
    return <p className="room-line" role="alert">{parsed.error || "The hillside could not be read."}</p>;
  }
  const hillside = h;
  const lay = layout;
  const pathsOk = paths;
  const myTurn = seat !== "" && hillside.seat === seat && progress.stage === "orchard";
  const pouch = seat ? hillside.hands[seat] : [];
  const tree = packet !== null ? pouch[packet] ?? null : null;
  const plantable = myTurn && !pending && !nodeDown;
  const pickedOk = picked !== null && hillside.mounds[picked]?.tree === "" ? picked : null;
  const look = tree && pickedOk !== null ? preview(hillside, tree, pickedOk) : null;
  const trialGrown = tree && pickedOk !== null ? yields(hillside.mounds.map((m, i) => (i === pickedOk ? { ...m, tree } : m))) : null;
  const left = budgetLeft(progress, height);
  const done = progress.stage !== "orchard";
  const seasons = hillside.reports.length;
  const markup = sceneMarkup({
    hillside, layout: lay, plantable, picked: pickedOk, reduced, fresh, flash, focusSeason: focusSeason ?? (done ? step : null),
    trial: tree && pickedOk !== null && trialGrown ? { mound: pickedOk, tree, grown: trialGrown.map((v) => Math.max(0, v)) } : null,
    pending: pending ? { mound: pending.mound, tree: pending.tree } : null,
  });

  function pickMound(target: EventTarget | null) {
    const el = (target as Element | null)?.closest?.("[data-mound]");
    if (!el || !plantable) return;
    const i = Number(el.getAttribute("data-mound"));
    if (!Number.isInteger(i) || hillside.mounds[i]?.tree !== "") return;
    setProblem("");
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
    onSheet({ stage: "confirm", title: "Plant this tree", facts, busy: false, fallback, onSign: () => { void send(); } });
  }

  function signMain(pkg: string, func: string, args: string[], title: string, facts: [string, string][], form: Record<string, string>) {
    const fallback = transactionLink(config, pkg, func, form);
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

  const planter = hillside.seat === "a" ? "Player A" : hillside.seat === "b" ? "Player B" : "";
  const status = progress.stage === "ended"
    ? `The block budget ran out before the harvest. ${hillside.harvest} in the basket.`
    : hillside.seat === ""
      ? `The harvest is in: ${hillside.harvest}.`
      : myTurn
        ? pending ? "Your tree is on its way to the chain." : "Your turn to plant."
        : seat ? `${planter} plants now.` : `${planter} plants now. You're watching.`;

  return (
    <div className="orchard-hill">
      <div className="orchard-almanac" role="list" aria-label="The almanac">
        {hillside.almanac.map((w, k) => {
          const now = progress.stage === "orchard" && k === Math.min(7, Math.floor(hillside.turn / 2));
          const past = k < hillside.reports.length;
          return (
            <button
              key={k}
              type="button"
              role="listitem"
              className={`orchard-season is-${w.weather}${now ? " is-now" : ""}${past ? " is-past" : ""}`}
              aria-current={now ? "true" : undefined}
              aria-label={`Season ${k + 1}, ${YEAR[yearPart(k + 1)]}: ${WEATHER_NAME[w.weather]}${w.place ? ` at ${w.place}` : ""}${past ? ". " + hillside.reports[k] : ""}`}
              onMouseEnter={() => setFocusSeason(k)}
              onMouseLeave={() => setFocusSeason(null)}
              onFocus={() => setFocusSeason(k)}
              onBlur={() => setFocusSeason(null)}
              onClick={done && past ? () => setStep(k) : undefined}
              aria-pressed={done && past ? step === k : undefined}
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
          <button className="quiet-button" type="button" disabled={step === 0} onClick={() => setStep(step === null ? seasons - 1 : step - 1)}>‹ Earlier</button>
          <p aria-live="polite">{step === null
            ? <>The whole garden. Step through the seasons to see where each weather struck.</>
            : <><b>Season {step + 1} · {YEAR[yearPart(step + 1)]}</b> {hillside.reports[step]}</>}</p>
          <button className="quiet-button" type="button" disabled={step === seasons - 1} onClick={() => setStep(step === null ? 0 : step + 1)}>Later ›</button>
          {step !== null && <button className="quiet-button" type="button" onClick={() => setStep(null)}>The whole garden</button>}
        </div>
      )}

      <div
        ref={sceneBox}
        className={`orchard-scene-box${portrait ? " is-portrait" : ""}${plantable && tree ? " is-planting" : ""}`}
        onClick={(event: MouseEvent<HTMLDivElement>) => pickMound(event.target)}
        onKeyDown={onSceneKey}
        dangerouslySetInnerHTML={{ __html: markup }}
      />

      <div className="orchard-bar">
        <p className="orchard-status" role="status">{status}{left !== null && progress.stage === "orchard" ? left > 0 ? ` ${left} blocks left in the budget.` : " The block budget has passed." : ""}</p>
        {seat && progress.stage === "orchard" && (
          <div className="orchard-pouch" role="radiogroup" aria-label="Your seed pouch">
            {pouch.map((kind, i) => (
              <button
                key={`${i}-${kind}`}
                type="button"
                role="radio"
                aria-checked={packet === i}
                className={`orchard-packet${packet === i ? " is-chosen" : ""}`}
                disabled={!myTurn || !!pending}
                onClick={() => { setProblem(""); setPacket(packet === i ? null : i); }}
              >
                <TreeFigure kind={kind} size={34} grown={kind === "hive" ? 0 : 2} />
                <span>{TREE_NAME[kind]}</span>
              </button>
            ))}
            <span className="orchard-bag">{hillside.bag} in the bag</span>
          </div>
        )}
        {myTurn && !pending && (
          <div className="orchard-preview" aria-live="polite">
            {!tree && <p className="half-note">Choose a seed packet, then an empty mound.</p>}
            {tree && pickedOk === null && <p className="half-note">Now choose an empty mound for the {TREE_NAME[tree].toLowerCase()}.</p>}
            {tree && pickedOk !== null && look && (
              <>
                <ul>{previewLines(hillside, tree, look).map((line, i) => <li key={i}>{line}</li>)}</ul>
                <button className="flame-button" type="button" disabled={nodeDown} onClick={plant}>Plant the {TREE_NAME[tree].toLowerCase()}</button>
                <p className="fallback-note">Or plant on <a href={transactionLink(config, pathsOk.hillside, "Plant", { runID: run, packet: String(packet), mound: String(pickedOk) })}>gnoweb</a>.</p>
              </>
            )}
          </div>
        )}
        {seat && progress.stage === "orchard" && left !== null && left <= 0 && (
          <button className="quiet-button" type="button" disabled={nodeDown} onClick={() => signMain(pathsOk.hillside, "Settle", [run, ""], "Record the end", [["Run", run], ["Reason", "The block budget has passed."]], { runID: run, reason: "" })}>Record the end</button>
        )}
        {seat && needsResult && (
          <div className="duel-actions">
            <button className="flame-button" type="button" disabled={nodeDown} onClick={() => signMain(pathsOk.vault, "OpenVault", [run], "Record the ending", [["Run", run], ["Harvest", String(hillside.harvest)]], { runID: run })}>Record the ending in the book</button>
            <p className="half-note">Either of you can record it. An ended run stays off the board.</p>
          </div>
        )}
        {seat && progress.stage === "finale" && (
          <div className="duel-actions">
            <button className="flame-button" type="button" disabled={nodeDown} onClick={() => signMain(pathsOk.vault, "OpenVault", [run], "Record the harvest", [["Run", run], ["Harvest", String(hillside.harvest)]], { runID: run })}>Record the harvest</button>
            <p className="half-note">Either of you can record it. It writes your harvest in the book.</p>
          </div>
        )}
        {seat && (progress.stage === "guest" || progress.stage === "complete") && guests.filter((guest) => !entered.has(guest.path)).map((guest) => (
          <button key={guest.path} className="flame-button" type="button" disabled={nodeDown} onClick={() => signMain(guest.path, "Enter", [lobby, run], "Enter the guest room", [["Run", run], ["Room", guest.title || guest.path], ["Publisher", guest.path.split("/")[2] ?? ""], ["Target", guest.path]], { lobby, runID: run })}>Enter {guest.title || "the guest room"}</button>
        ))}
        {problem && <p className="field-error" role="alert">{problem}</p>}
      </div>

      {hillside.reports.length > 0 && (
        <ol className="orchard-log" aria-label="Season log" reversed>
          {hillside.reports.map((report, k) => ({ report, k })).reverse().map(({ report, k }) => (
            <li key={k}><b>Season {k + 1}</b> {report}</li>
          ))}
        </ol>
      )}
      <p><a className="fallback-link" href={realmLink(config, pathsOk.hillside, run)}>The hillside on gnoweb</a></p>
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
