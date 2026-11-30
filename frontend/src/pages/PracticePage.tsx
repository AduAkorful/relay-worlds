import { useEffect, useState } from "react";
import type { AppConfig } from "../config";
import type { DuelBoard } from "../chain/duel";
import type { Progress } from "../chain/progress";
import { DuelHall } from "../duel/DuelHall";
import { move, newGame, resign } from "../duel/practice";
import { LanternPractice } from "../lantern/LanternPractice";
import { OrchardHillside } from "../orchard/OrchardHillside";
import { newPractice, plant, type Practice } from "../orchard/practice";
import { TopBar } from "../ui/Chrome";
import { useAccount } from "../wallet/account";
import { WorldScope } from "../worlds/context";
import { presentationFor } from "../worlds/registry";
import { NotFoundPage } from "./EdgePages";
import { useScore } from "../sound/sound";
import { styleFor } from "../sound/states";

/**
 * Practice, with no wallet: both seats on one screen, run by the same rules ports and room
 * screens as a real run. Nothing here is signed, sent or recorded.
 */
export function PracticePage({ config, worldId }: { config: AppConfig; worldId: string }) {
  const world = presentationFor(worldId);
  const account = useAccount(config);
  useEffect(() => { if (world) document.title = `Practice · ${world.name} · Relay Worlds`; }, [world]);
  // Practice plays the game's music; the Duel and Orchard screens follow their own board and hillside.
  useScore(world ? styleFor(world.kind) : null, world?.kind === "duel" ? "dawn" : world?.kind === "orchard" ? "spring" : "floor");
  if (!world) return <NotFoundPage />;
  return (
    <WorldScope world={world} className="app-shell landing practice-page">
      <TopBar inWorld wallet={account.wallet} onConnect={account.connect} onDisconnect={account.disconnect} />
      <main>
        <section className="practice-head">
          <span className="room-kicker">{world.name.toUpperCase()} · PRACTICE · NO WALLET</span>
          <h1 className="hero-title">Practice <em>{world.name}</em></h1>
          <p className="hero-lede">Both seats play on this screen, taking turns. The rules are the ones the chain uses, but nothing is signed, sent or recorded.</p>
          <p><a className="text-link" href={`/w/${world.id}`}>Play it for real with a partner →</a></p>
        </section>
        {world.kind === "duel" ? <DuelPractice config={config} worldId={worldId} />
          : world.kind === "orchard" ? <OrchardPractice config={config} worldId={worldId} />
          : <LanternPractice />}
      </main>
      <footer className="site-footer"><span>Relay Worlds</span><span>Practice runs stay in this browser</span></footer>
    </WorldScope>
  );
}

/** The run fields the room screens read. Practice has no run on chain, so the seats are empty. */
function practiceProgress(world: string, tier: string, stage: "duel" | "orchard", seed: number): Progress {
  return {
    format: 3, world, runId: String(seed), tier, split: false, stage, floor: 1, seats: { a: "", b: "" },
    triesLeft: null, hintLevel: 0, budget: { start: 0, length: 0 }, bank: { seat: "", floor: 0 }, banked: 0,
    failed: "", rank: 0, keys: { pubA: "", pubB: "", anchor: "", rekeySeat: "", rekeyPub: "", rekeySealed: "" }, guests: [], floors: [],
  };
}

const noop = () => undefined;

function DuelPractice({ config, worldId }: { config: AppConfig; worldId: string }) {
  const [game, setGame] = useState(0);
  const [board, setBoard] = useState<DuelBoard>(() => newGame());
  const play = (func: string, args: string[]): string => {
    const next = func === "Move" ? move(board, args[1] ?? "", args[2] ?? "", args[3] ?? "") : func === "Resign" ? resign(board) : "Practice has no draw offers.";
    if (typeof next === "string") return next;
    setBoard(next);
    return "";
  };
  return (
    <>
      <DuelHall key={game} config={config} worldId={worldId} lobby="" progress={practiceProgress(worldId, "gentle", "duel", game)}
        address="" nodeDown={false} onConnect={noop} onSheet={noop} guests={[]} practice={{ board, play }} />
      {board.result && <p><button className="quiet-button" type="button" onClick={() => { setBoard(newGame()); setGame(game + 1); }}>Practise again</button></p>}
    </>
  );
}

function OrchardPractice({ config, worldId }: { config: AppConfig; worldId: string }) {
  const [tier, setTier] = useState("gentle");
  const [game, setGame] = useState(1);
  const [state, setState] = useState<Practice | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setState(null);
    newPractice(tier).then((next) => { if (live) setState(next); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [tier, game]);
  if (failed) return <p role="alert">This browser could not draw a practice hillside.</p>;
  if (!state) return <p className="chain-status" role="status"><span className="chain-dot" />Drawing a hillside…</p>;
  const sow = (packet: number, mound: number): string => {
    const next = plant(state, packet, mound);
    if (typeof next === "string") return next;
    setState(next);
    return "";
  };
  return (
    <>
      <div className="segmented" role="tablist" aria-label="Tier">
        {["gentle", "standard", "hard"].map((id) => (
          <button key={id} type="button" role="tab" aria-selected={tier === id} onClick={() => { setTier(id); setGame(game + 1); }}>{id[0]!.toUpperCase() + id.slice(1)}</button>
        ))}
      </div>
      <OrchardHillside key={game} config={config} worldId={worldId} lobby="" progress={practiceProgress(worldId, tier, "orchard", game)}
        address="" nodeDown={false} height="0" onConnect={noop} onSheet={noop} guests={[]} practice={{ hillside: state.hillside, plant: sow }} />
      {state.hillside.seat === "" && <p><button className="quiet-button" type="button" onClick={() => setGame(game + 1)}>Practise again</button></p>}
    </>
  );
}
