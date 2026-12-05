import { useEffect, useMemo, useRef, useState } from "react";
import { useCatalog, useGuestRooms } from "../chain/catalog";
import { useHealth } from "../chain/health";
import type { Progress } from "../chain/progress";
import { presentRun, runTab } from "../chain/progress";
import { harvestLine } from "../orchard/words";
import { resultLine } from "../chain/record";
import { useRun } from "../chain/runStore";
import type { AppConfig } from "../config";
import { canonicalRunId, packageLink, realmLink, realmPathLink } from "../gno";
import { NodeBanner } from "../ui/NodeBanner";
import { RunLayout } from "../ui/RunLayout";
import type { ProofEntry } from "../ui/Rail";
import { SigningSheet, type TxSheet } from "../ui/SigningSheet";
import { useAccount } from "../wallet/account";
import { dismissTx, usePending } from "../wallet/watch";
import { presentationFor } from "../worlds/registry";
import { UnknownWorldPage } from "./EdgePages";
import { MissingRunPage } from "./MissingRun";
import { RunMotion, RunSound } from "./run/RunMotion";
import { useScore } from "../sound/sound";
import { runState, styleFor } from "../sound/states";
import { SoundOffer } from "../ui/SoundPanel";
import { SpectatorRoom } from "./run/SpectatorRoom";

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

  // The world's music follows the run; the Duel and Orchard screens refine it during play.
  const scoreStyle = world ? styleFor(world.kind) : null;
  useScore(scoreStyle, progress && scoreStyle ? runState(scoreStyle, progress) : "waiting");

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
      : progress?.stage === "invitation" && account.wallet.kind !== "connected"
        ? "Connect your wallet to play."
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
          <SoundOffer />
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
      {progress && scoreStyle && <RunSound progress={progress} style={scoreStyle} seat={memberSeat} />}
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

function seatRole(address: string, progress: Progress | null): string {
  if (!progress) return "Watching";
  if (address === progress.seats.a) return "Player A";
  if (address && address === progress.seats.b) return "Player B";
  return "Not in this run";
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
