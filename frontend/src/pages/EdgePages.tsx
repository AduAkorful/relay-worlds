import { useEffect } from "react";
import { Epigraph, platformEpigraphs } from "../ui/Epigraph";

export function MisconfiguredPage({ missing }: { missing: string[] }) {
  useEffect(() => { document.title = "Relay Worlds isn't set up"; }, []);
  return (
    <main className="plain-page">
      <div className="plain-card">
        <h1>This copy of Relay Worlds isn't set up</h1>
        <p>These settings are missing or invalid. No default network is used.</p>
        <ul className="missing-list">{missing.map((item) => <li key={item}><code>{item}</code></li>)}</ul>
      </div>
    </main>
  );
}

export function ChainMismatchPage({ expected, actual }: { expected: string; actual: string }) {
  useEffect(() => { document.title = "Relay Worlds isn't set up"; }, []);
  return (
    <main className="plain-page">
      <div className="plain-card">
        <h1>This node is a different chain</h1>
        <p>The app is set to <span className="mono">{expected}</span>. The node reports <span className="mono">{actual}</span>.</p>
        <p>No other network is used.</p>
      </div>
    </main>
  );
}

export function UnknownWorldPage({ name }: { name: string }) {
  useEffect(() => { document.title = "Unknown world · Relay Worlds"; }, []);
  return (
    <main className="plain-page">
      <div className="plain-card">
        <h1>We don't know a world called "{name}".</h1>
        <Epigraph line={platformEpigraphs.unknownWorld} />
        <p><a href="/">Relay Worlds</a></p>
        <p><a href="/#worlds">Browse worlds</a></p>
      </div>
    </main>
  );
}

export function NotFoundPage() {
  useEffect(() => { document.title = "Page not found · Relay Worlds"; }, []);
  return (
    <main className="plain-page">
      <div className="plain-card">
        <h1>This page doesn't exist</h1>
        <Epigraph line={platformEpigraphs.notFound} />
        <p><a href="/">Back to Relay Worlds</a></p>
      </div>
    </main>
  );
}
