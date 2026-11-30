import { PracticePage } from "./pages/PracticePage";
import { useEffect, useMemo } from "react";
import { readConfig } from "./config";
import { canonicalRunId, canonicalWorldId } from "./gno";
import { useHealth } from "./chain/health";
import { ChainMismatchPage, MisconfiguredPage, NotFoundPage } from "./pages/EdgePages";
import { HowToPlayPage } from "./pages/HowToPlayPage";
import { HubPage } from "./pages/HubPage";
import { MyRunsPage } from "./pages/MyRunsPage";
import { ReplayPage } from "./pages/ReplayPage";
import { RunPage } from "./pages/RunPage";
import { WorldPage } from "./pages/WorldPage";
import { NamesProvider } from "./ui/PlayerName";

export function App() {
  const { config, missing } = useMemo(readConfig, []);
  const path = window.location.pathname.replace(/\/+$/, "") || "/";

  useEffect(() => {
    const theme = new URLSearchParams(window.location.search).get("theme");
    if (theme === "night" || theme === "day") document.documentElement.setAttribute("data-theme", theme);
  }, []);

  if (!config || missing.length > 0) return <MisconfiguredPage missing={missing} />;
  return <NamesProvider config={config}><Routed config={config} path={path} /></NamesProvider>;
}

function Routed({ config, path }: { config: NonNullable<ReturnType<typeof readConfig>["config"]>; path: string }) {
  const health = useHealth(config);
  if (health.mismatch && health.network) return <ChainMismatchPage expected={config.chainId} actual={health.network} />;
  if (path === "/") return <HubPage config={config} />;
  if (path === "/runs") return <MyRunsPage config={config} />;
  if (path === "/how-to-play") return <HowToPlayPage config={config} />;
  const worldOnly = /^\/w\/([a-z0-9-]+)$/.exec(path);
  if (worldOnly && canonicalWorldId(worldOnly[1]!)) return <WorldPage config={config} worldId={worldOnly[1]!} />;
  const practice = /^\/w\/([a-z0-9-]+)\/practice$/.exec(path);
  if (practice && canonicalWorldId(practice[1]!)) return <PracticePage config={config} worldId={practice[1]!} />;
  const floor = /^\/w\/([a-z0-9-]+)\/run\/([^/]+)\/floor\/([^/]+)$/.exec(path);
  if (floor && canonicalWorldId(floor[1]!)) {
    if (!canonicalRunId(floor[2]!) || !/^[1-9][0-9]{0,2}$/.test(floor[3]!)) return <NotFoundPage />;
    return <ReplayPage config={config} worldId={floor[1]!} runId={floor[2]!} floor={Number(floor[3])} />;
  }
  const run = /^\/w\/([a-z0-9-]+)\/run\/([^/]+)$/.exec(path);
  if (run && canonicalWorldId(run[1]!)) return <RunPage config={config} worldId={run[1]!} runId={run[2]!} />;
  return <NotFoundPage />;
}
