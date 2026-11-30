import { useEffect, useState } from "react";
import { Epigraph, platformEpigraphs } from "../ui/Epigraph";
import { useCatalog } from "../chain/catalog";
import type { AppConfig } from "../config";
import { NodeBanner } from "../ui/NodeBanner";
import { useScore } from "../sound/sound";
import { RunRow } from "../ui/RunRow";
import { SigningSheet } from "../ui/SigningSheet";
import { TopBar } from "../ui/Chrome";
import { useAccount } from "../wallet/account";
import { dismissTx, usePending } from "../wallet/watch";
import { useMyRuns } from "./useMyRuns";

export function MyRunsPage({ config }: { config: AppConfig }) {
  useScore("hub", "bed");
  const catalog = useCatalog(config);
  const account = useAccount(config);
  const address = account.wallet.kind === "connected" ? account.wallet.address : "";
  const pending = usePending(config, address);
  const [historyPage, setHistoryPage] = useState(0);
  const [inboxPage, setInboxPage] = useState(0);
  const mine = useMyRuns(config, catalog.worlds, address, false, historyPage * 50);
  const inbox = useMyRuns(config, catalog.worlds, address, true, inboxPage * 50);
  const names = new Map((catalog.worlds ?? []).map((world) => [world.id, world.name]));
  const lobbies = new Map((catalog.worlds ?? []).map((world) => [world.id, world.lobby]));

  useEffect(() => { document.title = "Your runs · Relay Worlds"; }, []);

  return (
    <div className="app-shell hub">
      <TopBar wallet={account.wallet} onConnect={account.connect} onDisconnect={account.disconnect} />
      <NodeBanner config={config} />
      <main>
        <span className="room-kicker">YOUR RUNS</span>
        <h1 className="hero-title">Every world, one list.</h1>
        <Epigraph line={platformEpigraphs.myRuns} />
        {!address ? (
          <div className="empty-block">
            <p>Connect a wallet to see your runs and invitations.</p>
            <button type="button" className="flame-button" onClick={account.connect}>Connect wallet</button>
          </div>
        ) : <>
          <RunList title="Incoming invitations" list={inbox} page={inboxPage} onPage={setInboxPage} names={names} lobbies={lobbies} config={config} />
          <RunList title="Accepted runs and sent invitations" list={mine} page={historyPage} onPage={setHistoryPage} names={names} lobbies={lobbies} config={config} />
        </>}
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

function RunList({ title, list, page, onPage, names, lobbies, config }: {
  title: string; list: ReturnType<typeof useMyRuns>; page: number; onPage: (page: number) => void; names: Map<string, string>; lobbies: Map<string, string>; config: AppConfig;
}) {
  return <section className="run-list">
    <h2>{title}</h2>
    {list.error && <p role="alert">{list.error}</p>}
    {list.pending && <p role="status">Reading…</p>}
    {list.rows?.length === 0 && !list.error && <p>No runs on this page.</p>}
    {list.rows?.map((row) => <RunRow key={`${row.world}-${row.id}`} row={row} name={names.get(row.world) || row.world} config={config} lobby={lobbies.get(row.world)} />)}
    {(page > 0 || list.more) && <div className="action-buttons">
      <button className="quiet-button" disabled={page === 0 || list.pending} onClick={() => onPage(page - 1)}>Previous page</button>
      <button className="quiet-button" disabled={!list.more || list.pending} onClick={() => onPage(page + 1)}>Next page</button>
    </div>}
  </section>;
}
