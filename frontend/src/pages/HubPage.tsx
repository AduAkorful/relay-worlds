import { packageLink } from "../gno";
import { useEffect, useState } from "react";
import { Epigraph, platformEpigraphs } from "../ui/Epigraph";
import type { FormEvent } from "react";
import { useCatalog } from "../chain/catalog";
import type { DirectoryWorld } from "../chain/directory";
import { useHealth } from "../chain/health";
import type { AppConfig } from "../config";
import { RelayMark, TopBar } from "../ui/Chrome";
import { roomNumeral } from "../ui/RoomHeading";
import { RunRow } from "../ui/RunRow";
import { NodeBanner } from "../ui/NodeBanner";
import { SoundOffer } from "../ui/SoundPanel";
import { useScore } from "../sound/sound";
import { SigningSheet } from "../ui/SigningSheet";
import { useAccount } from "../wallet/account";
import { dismissTx, usePending } from "../wallet/watch";
import { Baton, WorldScope } from "../worlds/context";
import { presentationFor } from "../worlds/registry";
import type { World } from "../worlds/types";
import { parseRejoin } from "./rejoin";
import { useMyRuns } from "./useMyRuns";

export function HubPage({ config }: { config: AppConfig }) {
  const catalog = useCatalog(config);
  const health = useHealth(config);
  const account = useAccount(config);
  const address = account.wallet.kind === "connected" ? account.wallet.address : "";
  const pending = usePending(config, address);
  const mine = useMyRuns(config, catalog.worlds, address);
  const names = new Map((catalog.worlds ?? []).map((world) => [world.id, world.name]));
  const lobbies = new Map((catalog.worlds ?? []).map((world) => [world.id, world.lobby]));
  const [query, setQuery] = useState("");
  const [invalid, setInvalid] = useState(false);
  const listed = (catalog.worlds ?? []).filter((entry) => entry.status !== "retired");
  const playable = listed.filter((entry) => presentationFor(entry.id) && entry.status !== "soon");
  const [worldId, setWorldId] = useState("");
  const chosen = playable.some((entry) => entry.id === worldId) ? worldId : playable[0]?.id ?? "";
  const bareNumber = /^\d+$/.test(query.trim());
  const nodeDown = health.down;

  useEffect(() => { document.title = "Relay Worlds"; }, []);
  useScore("hub", "bed");

  function rejoin(event: FormEvent) {
    event.preventDefault();
    const parsed = parseRejoin(query, bareNumber ? chosen : undefined);
    if (!parsed || !playable.some((entry) => entry.id === parsed.worldId)) {
      setInvalid(true);
      return;
    }
    window.location.assign(`/w/${parsed.worldId}/run/${parsed.runId}`);
  }

  return (
    <div className="app-shell hub">
      <TopBar wallet={account.wallet} onConnect={account.connect} onDisconnect={account.disconnect} />
      <NodeBanner config={config} />
      <SoundOffer />
      <main className={nodeDown ? "is-stale" : undefined}>
        <section className="title-page" aria-labelledby="title-name">
          <RelayMark size={132} lit />
          <p className="title-kicker">A two-player adventure · kept on Gno.land</p>
          <h1 className="title-name" id="title-name"><span className="title-sc">Relay</span> <em>Worlds</em></h1>
          <p className="title-rule" aria-hidden="true"><span>❦</span></p>
          <p className="title-blurb">In which two friends pass one light between them, each sees only half the clue, and every handoff is written down for good.</p>
          <div className="title-actions">
            <a className="flame-button" href="#worlds">Choose your world →</a>
            <a className="quiet-button" href="/how-to-play#sample">Try a floor, no wallet</a>
          </div>
          <details className="title-return">
            <summary>Returning to a run? <span>Paste its link or number</span></summary>
            <form className="hub-rejoin" onSubmit={rejoin}>
              <label className="field field--inline">
                <span className="visually-hidden">Run link or number</span>
                <input
                  placeholder="Paste a run link, or a run number"
                  value={query}
                  aria-invalid={invalid || undefined}
                  aria-describedby={invalid ? "rejoin-error" : undefined}
                  onChange={(event) => { setQuery(event.target.value); setInvalid(false); }}
                />
                <button className="quiet-button" type="submit">Rejoin →</button>
              </label>
              {bareNumber && playable.length > 0 && (
                <label className="field world-pick">
                  <span>Which world?</span>
                  <select value={chosen} onChange={(event) => setWorldId(event.target.value)}>
                    {playable.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                  </select>
                </label>
              )}
              {invalid && <p id="rejoin-error" className="field-error" role="alert">That isn't a run link or number.</p>}
            </form>
          </details>
        </section>

        <section className="title-sections" aria-label="How it plays">
          <article>
            <span className="title-num">§1</span>
            <h2>Invite a partner</h2>
            <p>Player A writes the invitation. Player B accepts it from their own wallet, and the two seats are fixed for the run.</p>
          </article>
          <article>
            <span className="title-num">§2</span>
            <h2>Each of you sees half</h2>
            <p>One screen holds the colours, the other holds the key. Read your half aloud, and your partner acts on it.</p>
            <SplitIllustration />
          </article>
          <article>
            <span className="title-num">§3</span>
            <h2>The chain keeps the tale</h2>
            <p>Each room accepts only its player. Every handoff, miss and finish is recorded, and guest rooms can greet the pair afterwards.</p>
          </article>
        </section>

        <section className="world-shelf" id="worlds" aria-label="Worlds">
          <Epigraph className="epigraph--center" line={platformEpigraphs.worlds} />
          <div className="shelf-head"><span className="eyebrow">The worlds</span><span className="shelf-note">Each world is its own book, with its own rooms, colours and light.</span></div>
          {catalog.pending && !catalog.worlds && (
            <div className="run-list" aria-busy="true">
              <div className="skeleton" />
              <p className="chain-status"><span className="chain-dot" />Reading the directory…</p>
            </div>
          )}
          {catalog.error && !catalog.worlds && <p className="field-error" role="alert">{catalog.error}</p>}
          <div className="world-grid">
            {listed.map((entry, index) => {
              const world = presentationFor(entry.id);
              if (!world || entry.status === "soon") return <SoonCard key={entry.id} entry={entry} chapter={index} />;
              return <WorldEnter key={entry.id} entry={entry} chapter={index} world={{ ...world, name: entry.name }} />;
            })}
          </div>
          <p className="builder-note" id="builders">
            <span className="eyebrow">For builders</span>
            Deploy your own realm. It registers in the directory and reads the world's record. A new room does not need a new door.{" "}
            <a href="/how-to-play#builders">Read the extension guide</a>
          </p>
        </section>

        <section className="my-runs" aria-label="Your runs">
          <div className="shelf-head">
            <span className="eyebrow">Your runs</span>
            {!address && <span className="shelf-note">Connect a wallet to see runs you're part of in every world.</span>}
          </div>
          {mine.error && <p className="field-error" role="alert">{mine.error}</p>}
          {!address ? null : mine.pending ? (
            <div className="run-list" aria-busy="true">
              <div className="skeleton" />
              <p className="chain-status"><span className="chain-dot" />Reading your runs…</p>
            </div>
          ) : mine.rows && mine.rows.length === 0 ? (
            <p className="board-empty">You haven't played a run yet. <a href="/runs">All your runs →</a></p>
          ) : (
            <div className="run-list">
              {mine.rows?.slice(0, 3).map((row) => <RunRow key={`${row.world}-${row.id}`} row={row} name={names.get(row.world) || row.world} config={config} lobby={lobbies.get(row.world)} />)}
              <a className="text-link" href="/runs">All your runs →</a>
            </div>
          )}
        </section>
      </main>
      <footer className="site-footer"><span>Relay Worlds</span><a href={packageLink(config, config.directoryPath)} target="_blank" rel="noreferrer">The directory on gnoweb ↗</a><span>Built on Gno.land</span></footer>
      <SigningSheet
        chainId={config.chainId}
        account={account.sheet}
        tx={account.sheet ? null : pending}
        onDismiss={() => { if (!account.sheet) dismissTx(config, address); account.dismiss(); }}
        onSwitch={account.useNetwork}
      />
    </div>
  );
}

function SoonCard({ entry, chapter }: { entry: DirectoryWorld; chapter: number }) {
  return (
    <article className="world-card world-card--soon">
      <span className="world-status">Chapter {roomNumeral(chapter)} · {entry.status === "soon" ? "Coming later" : entry.status}</span>
      <h2>{entry.name}</h2>
      <p>This world has no rooms in this app yet.</p>
    </article>
  );
}

function WorldEnter({ entry, world, chapter }: { entry: DirectoryWorld; world: World; chapter: number }) {
  const name = world.name.replace(/^The /, "");
  const status = entry.status === "live" ? "Play now" : entry.status === "test" ? "Test world" : entry.status;
  return (
    <WorldScope world={world} className="world-card">
      <div className="world-card-art">
        <div className="world-card-glow" />
        {world.CardArt ? <world.CardArt /> : <Baton seed={`${world.id}-card`} size={54} state="yours" />}
      </div>
      <span className="world-status">Chapter {roomNumeral(chapter)} · {status}</span>
      <h2><world.Mark size={20} /> {world.name}</h2>
      <p>{world.tagline}</p>
      <ol className="world-rooms">{world.rooms.map((room) => <li key={room.key}>{room.title}</li>)}</ol>
      <a className="flame-button" href={`/w/${world.id}`}><span>Enter {name}</span></a>
    </WorldScope>
  );
}

/**
 * A wordless picture of the split clue in printer's inks. It is an illustration of the idea,
 * not a world's palette and not a floor: the letters spell what each player does with their half.
 */
function SplitIllustration() {
  const inks = ["var(--ink-a)", "var(--ink-b)", "var(--ink-c)", "var(--ink-d)"];
  // The key is listed out of order, so neither half spells the word alone.
  const key: Array<[string, string]> = [["var(--ink-c)", "A"], ["var(--ink-a)", "R"], ["var(--ink-d)", "D"], ["var(--ink-b)", "E"]];
  return (
    <figure className="split-art" aria-label="Illustration: Player A sees four coloured panes, Player B sees which letter each colour means.">
      <div className="split-screen">
        <small>Player A sees</small>
        <div className="split-panes">{inks.map((ink) => <i key={ink} style={{ background: ink }} />)}</div>
      </div>
      <span className="split-seam" aria-hidden="true" />
      <div className="split-screen">
        <small>Player B sees</small>
        <ul className="split-key">{key.map(([ink, letter]) => <li key={ink}><i style={{ background: ink }} />{letter}</li>)}</ul>
      </div>
    </figure>
  );
}
