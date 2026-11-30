import { useEffect, useState } from "react";
import { Epigraph, platformEpigraphs } from "../ui/Epigraph";
import { useCatalog } from "../chain/catalog";
import type { AppConfig } from "../config";
import { NodeBanner } from "../ui/NodeBanner";
import { useScore } from "../sound/sound";
import { FloorRules, WorldSteps } from "../ui/HowToPlay";
import { SigningSheet } from "../ui/SigningSheet";
import { TopBar } from "../ui/Chrome";
import { useAccount } from "../wallet/account";
import { dismissTx, usePending } from "../wallet/watch";
import { presentationFor } from "../worlds/registry";
import { SampleFloor } from "./SampleFloor";

export function HowToPlayPage({ config }: { config: AppConfig }) {
  useScore("hub", "bed");
  const catalog = useCatalog(config);
  const account = useAccount(config);
  const address = account.wallet.kind === "connected" ? account.wallet.address : "";
  const pending = usePending(config, address);
  const teaching = (catalog.worlds ?? []).flatMap((entry) => {
    if (entry.status === "soon" || entry.status === "retired") return [];
    const world = presentationFor(entry.id);
    return world ? [{ ...world, name: entry.name }] : [];
  });
  const [worldId, setWorldId] = useState(() => new URLSearchParams(window.location.search).get("world") ?? "");
  const world = teaching.find((item) => item.id === worldId) ?? teaching[0];

  useEffect(() => { document.title = "How to play · Relay Worlds"; }, []);

  function choose(id: string) {
    setWorldId(id);
    const url = new URL(window.location.href);
    url.searchParams.set("world", id);
    window.history.replaceState(null, "", url);
  }

  return (
    <div className="app-shell hub prose-page">
      <TopBar wallet={account.wallet} onConnect={account.connect} onDisconnect={account.disconnect} />
      <NodeBanner config={config} />
      <main>
        <span className="room-kicker">HOW TO PLAY</span>
        <h1 className="hero-title">Two seats. One relay.</h1>
        <p className="hero-lede">A run is a chain of rooms. Each room accepts one of you. The chain records the handoff before the next room opens.</p>
        <Epigraph line={platformEpigraphs.howToPlay} />

        <SampleFloor />

        <section id="wallet" className="prose-section">
          <h2>Wallet</h2>
          <p><a href="https://adena.app/">Install Adena</a>, then connect it to <b>{config.chainId}</b>. Connecting shares your address so the page can show your seat. It does not sign a move.</p>
          <p>Every move can also be signed on gnoweb, without Adena. Each action keeps that link.</p>
        </section>

        <section id="test-tokens" className="prose-section">
          <h2>Test tokens</h2>
          <p>A signature needs test tokens to pay the network fee. Nothing here uses real money. Use the <a href="https://docs.gno.land/users/third-party-wallets/">Gno test-token instructions</a> to fund each wallet.</p>
        </section>

        <section id="steps" className="prose-section">
          <h2>A run, step by step</h2>
          <p>Player A invites Player B. After that, each room names who may sign. The other seat watches.</p>
          {!catalog.worlds && <p className="chain-status"><span className="chain-dot" />Reading the directory…</p>}
          {world && teaching.length > 1 && (
            <div className="segmented" role="tablist" aria-label="World">
              {teaching.map((item) => (
                <button key={item.id} type="button" role="tab" aria-selected={item.id === world.id} onClick={() => choose(item.id)}>{item.name}</button>
              ))}
            </div>
          )}
          {world && <WorldSteps world={world} />}
        </section>

        {!world?.teach && <section id="floors" className="prose-section">
          <h2>Floors</h2>
          <FloorRules />
        </section>}

        <section id="gnoweb" className="prose-section">
          <h2>Playing without Adena</h2>
          <p>Choose the form under any action. It opens with the public fields filled in. Enter your answer or floor key directly on the form when requested. Sign there, then come back. This page notices when the room records it.</p>
        </section>

        <section id="builders" className="prose-section">
          <h2>For builders</h2>
          <Epigraph line={platformEpigraphs.builders} />
          <p>A guest room reads a world's record. The record keeps the win, the membership, and the heights. The finale room writes the win. It never lists guest rooms.</p>
          <p>These reads are what a guest room imports. The snippet is illustrative.</p>
          <pre className="snippet"><span className="snippet-note">illustrative</span>{`HasWon(lobby, runID)\nIsMember(lobby, runID, address)\nWonAt(lobby, runID)`}</pre>
          <p>Registering in the directory is what lists the room on the world page. The directory records the caller's own package path. Hiding an entry removes the listing. The room still works.</p>
          <pre className="snippet"><span className="snippet-note">illustrative</span>{`RegisterGuestRoom(world)`}</pre>
        </section>
      </main>
      <footer className="site-footer"><span>Relay Worlds</span><span>Built on Gno.land</span></footer>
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
