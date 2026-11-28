import { useEffect } from "react";
import { useCatalog } from "../chain/catalog";
import { useHealth } from "../chain/health";
import { useReplay } from "../chain/runStore";
import type { AppConfig } from "../config";
import { realmPathLink } from "../gno";
import { ReplayText } from "../ui/ClueView";
import { WorldScope } from "../worlds/context";
import { presentationFor } from "../worlds/registry";
import { UnknownWorldPage } from "./EdgePages";

export function ReplayPage({ config, worldId, runId, floor }: { config: AppConfig; worldId: string; runId: string; floor: number }) {
  const catalog = useCatalog(config);
  const entry = catalog.worlds?.find((world) => world.id === worldId);
  const presentation = presentationFor(worldId);
  const world = presentation && entry ? { ...presentation, name: entry.name } : null;
  const noun = world?.floorNoun ?? "floor";
  const read = useReplay(config, entry?.hub ?? "", entry ? runId : "", entry ? floor : 0);

  useEffect(() => {
    document.title = world ? `Replay · ${noun} ${floor} · Run ${runId.padStart(3, "0")}` : "Relay Worlds";
  }, [world, noun, floor, runId]);

  if (!catalog.worlds) return catalog.error ? <DirectoryError message={catalog.error} /> : <Reading config={config} />;
  if (!entry || !world) return <UnknownWorldPage name={worldId} />;

  return (
    <WorldScope world={world}>
      <main className="plain-page">
        <div className="plain-card replay-card">
          <h1>{world.name} · {noun} {floor}</h1>
          {read.pending && !read.text && <p>Reading this {noun}…</p>}
          {read.error && <p role="alert">{read.error}</p>}
          {read.text && <ReplayText text={read.text} />}
          <p className="replay-links">
            <a href={`/w/${world.id}/run/${runId}`}>Back to the run</a>
            <a href={realmPathLink(config, entry.hub, `${runId}/floor/${floor}`)}>This {noun} on gnoweb</a>
          </p>
        </div>
      </main>
    </WorldScope>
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
