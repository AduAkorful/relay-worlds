import { useEffect, useState } from "react";
import { Epigraph } from "../ui/Epigraph";
import type { FormEvent } from "react";
import { useCatalog, useGuestRooms } from "../chain/catalog";
import { useHealth } from "../chain/health";
import type { AppConfig } from "../config";
import { HowToPlayModal } from "../ui/HowToPlay";
import { GuestShelf } from "../ui/GuestShelf";
import { OpenSeatsList } from "../ui/OpenSeatsList";
import { DuelStandings } from "../duel/DuelStandings";
import { Leaderboard } from "../ui/Leaderboard";
import { NodeBanner } from "../ui/NodeBanner";
import { SoundOffer } from "../ui/SoundPanel";
import { useScore } from "../sound/sound";
import { styleFor } from "../sound/states";
import { TopBar } from "../ui/Chrome";
import { StartRun } from "./StartRun";
import { useAccount } from "../wallet/account";
import { packageLink } from "../gno";
import { WorldScope } from "../worlds/context";
import { presentationFor } from "../worlds/registry";
import type { World } from "../worlds/types";
import { UnknownWorldPage } from "./EdgePages";
import { parseRejoin } from "./rejoin";

export function WorldPage({ config, worldId }: { config: AppConfig; worldId: string }) {
  const catalog = useCatalog(config);
  const entry = catalog.worlds?.find((world) => world.id === worldId);
  const presentation = presentationFor(worldId);
  if (!catalog.worlds) return catalog.error ? <DirectoryError message={catalog.error} /> : <Reading config={config} />;
  if (!entry) return <UnknownWorldPage name={worldId} />;
  if (!presentation || entry.status === "soon") return <ComingSoon name={entry.name} />;
  if (entry.status === "retired") return <Retired name={entry.name} world={{ ...presentation, name: entry.name }} config={config} lobby={entry.lobby} record={entry.record} />;
  return <WorldLive config={config} world={{ ...presentation, name: entry.name }} lobby={entry.lobby} record={entry.record} retired={false} />;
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
  return (
    <div className="app-shell">
      <NodeBanner config={config} />
      <main className="plain-main"><p className="chain-status" role="status"><span className="chain-dot" />Reading the directory…</p></main>
    </div>
  );
}

function ComingSoon({ name }: { name: string }) {
  useEffect(() => { document.title = `${name} · Relay Worlds`; }, [name]);
  return (
    <main className="plain-page">
      <div className="plain-card">
        <h1>{name} is not in this app yet</h1>
        <p>The directory lists it. This app has rooms for worlds it knows how to draw.</p>
        <p><a href="/#worlds">Browse worlds</a></p>
      </div>
    </main>
  );
}

function Retired({ name, world, config, lobby, record }: { name: string; world: World; config: AppConfig; lobby: string; record: string }) {
  return <WorldLive config={config} world={{ ...world, name }} lobby={lobby} record={record} retired />;
}

function WorldLive({ config, world, lobby, record, retired }: { config: AppConfig; world: World; lobby: string; record: string; retired: boolean }) {
  const health = useHealth(config);
  const guests = useGuestRooms(config, world.id);
  // The world's own music, heard as if through the door: nobody is playing yet.
  useScore(styleFor(world.kind), "waiting");
  const [number, setNumber] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [teaching, setTeaching] = useState(false);
  const account = useAccount(config);
  const nodeDown = health.down;
  const [first, second] = world.premise.split(". ");
  const duel = world.kind === "duel";

  useEffect(() => { document.title = `${world.name} · Relay Worlds`; }, [world.name]);

  function rejoin(event: FormEvent) {
    event.preventDefault();
    const parsed = parseRejoin(number, world.id);
    if (!parsed || parsed.worldId !== world.id) { setInvalid(true); return; }
    window.location.assign(`/w/${parsed.worldId}/run/${parsed.runId}`);
  }

  return (
    <WorldScope world={world} className="app-shell landing">
      <NodeBanner config={config} />
      <SoundOffer />
      {retired && <p className="node-banner" role="status">This world is retired in the app. Existing runs and direct realm calls remain available.</p>}
      <TopBar inWorld wallet={account.wallet} onConnect={account.connect} onDisconnect={account.disconnect} />
      <main className={nodeDown ? "is-stale" : undefined}>
        <section className="hero">
          <div className="hero-copy">
            <span className="room-kicker">{world.name.toUpperCase()} · A RELAY WORLD</span>
            <h1 className="hero-title">{first}.<br /><em>{second}</em></h1>
            <Epigraph line={world.epigraph} />
            {duel ? (
              <p className="hero-lede">{world.tagline} Every move is a transaction, and the chain keeps the clock.</p>
            ) : world.kind === "orchard" ? (
              <p className="hero-lede">{world.tagline} Every tree is a transaction, and the chain counts the harvest.</p>
            ) : (
              <p className="hero-lede">{world.tagline} Each of you holds the {world.batonNoun} for your own room, and the chain confirms every handoff.</p>
            )}
            <p><a className="quiet-button" href={`/w/${world.id}/practice`}>Practise with no wallet</a></p>
            <div className="start-card">
              <div className="start-step">
                <span className="eyebrow">Start a run</span>
                <StartRun config={config} worldId={world.id} lobby={lobby} retired={retired} nodeDown={nodeDown} />
              </div>
              <div className="start-divider"><span>or</span></div>
              <form className="start-step rejoin" onSubmit={rejoin}>
                <span className="eyebrow">{duel ? "Rejoin a game" : "Rejoin your crew"}</span>
                <label className="field field--inline">
                  <span>Run number</span>
                  <input
                    inputMode="text"
                    placeholder="12, or a run link"
                    value={number}
                    aria-invalid={invalid || undefined}
                    aria-describedby={invalid ? "world-rejoin-error" : undefined}
                    onChange={(event) => { setNumber(event.target.value); setInvalid(false); }}
                  />
                  <button className="quiet-button" type="submit" aria-label="Open run">Open →</button>
                </label>
                {invalid && <p id="world-rejoin-error" className="field-error" role="alert">That isn't a run link or number.</p>}
              </form>
            </div>
          </div>
          <world.HeroArt />
        </section>

        <section className="journey" aria-label="How a run works">
          <ol className="journey-track">
            {world.rooms.map((room, index) => (
              <li key={room.key}>
                <span className="journey-node">{index + 1}</span>
                <b>{room.title}</b>
                <small>{room.who}</small>
              </li>
            ))}
          </ol>
          <p className="journey-note">{duel
            ? "Every move is a transaction from the seat whose turn it is. The hall checks it against the rules and the clock."
            : world.kind === "orchard"
              ? "Every tree is a transaction from the seat whose turn it is. The hillside checks the turn, the mound and the packet, and works out the weather."
              : "Every step is a transaction signed by the right wallet. Rooms check each move against the assigned wallet and floor."}</p>
          <p className="journey-links">
            <button className="text-link" type="button" aria-haspopup="dialog" onClick={() => setTeaching(true)}>How {world.name} is played</button>
            <a className="text-link" href={packageLink(config, lobby)} target="_blank" rel="noreferrer">{world.name} on gnoweb ↗</a>
          </p>
          {teaching && <HowToPlayModal world={world} onClose={() => setTeaching(false)} />}
        </section>

        {!retired && <OpenSeatsList config={config} worldId={world.id} lobby={lobby} openWorld={duel || world.kind === "orchard"} />}

        {duel
          ? <DuelStandings config={config} lobby={lobby} record={record} you={account.wallet.kind === "connected" ? account.wallet.address : ""} />
          : <Leaderboard config={config} worldId={world.id} lobby={lobby} record={record} harvest={world.kind === "orchard"} />}
        <GuestShelf config={config} worldId={world.id} rooms={guests} />
      </main>
      <footer className="site-footer"><span>Relay Worlds</span><span>Built on Gno.land</span></footer>
    </WorldScope>
  );
}

