import { lazy, Suspense, useEffect, useMemo } from "react";
import { readConfig } from "./config";
import { canonicalRunId, canonicalWorldId } from "./gno";
import { useHealth } from "./chain/health";
import { ChainMismatchPage, MisconfiguredPage, NotFoundPage } from "./pages/EdgePages";
import { HubPage } from "./pages/HubPage";
import { WorldPage } from "./pages/WorldPage";
import { NamesProvider } from "./ui/PlayerName";
import { ConfigProvider } from "./configContext";
import { watchHeldScroll } from "./ui/holdScroll";

// The hub and world pages load with the app. The game screens, practice, replay, My runs and How to play load
// when first visited, and are fetched in the background once the first page is idle.
const loadRun = () => import("./pages/RunPage");
const loadPractice = () => import("./pages/PracticePage");
const loadReplay = () => import("./pages/ReplayPage");
const loadRuns = () => import("./pages/MyRunsPage");
const loadHowTo = () => import("./pages/HowToPlayPage");
const RunPage = lazy(() => loadRun().then((m) => ({ default: m.RunPage })));
const PracticePage = lazy(() => loadPractice().then((m) => ({ default: m.PracticePage })));
const ReplayPage = lazy(() => loadReplay().then((m) => ({ default: m.ReplayPage })));
const MyRunsPage = lazy(() => loadRuns().then((m) => ({ default: m.MyRunsPage })));
const HowToPlayPage = lazy(() => loadHowTo().then((m) => ({ default: m.HowToPlayPage })));

function prefetchPages() {
  const all = () => { for (const load of [loadRun, loadPractice, loadHowTo, loadRuns, loadReplay]) void load().catch(() => undefined); };
  const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (idle) idle(all, { timeout: 4000 });
  else window.setTimeout(all, 2000);
}

export function App() {
  const { config, missing } = useMemo(readConfig, []);
  const path = window.location.pathname.replace(/\/+$/, "") || "/";

  useEffect(() => {
    const theme = new URLSearchParams(window.location.search).get("theme");
    if (theme === "night" || theme === "day") document.documentElement.setAttribute("data-theme", theme);
  }, []);

  useEffect(prefetchPages, []);
  useEffect(watchHeldScroll, []);

  if (!config || missing.length > 0) return <MisconfiguredPage missing={missing} />;
  return (
    <ConfigProvider value={config}>
      <NamesProvider config={config}>
        <Suspense fallback={null}>
          <Routed config={config} path={path} />
        </Suspense>
      </NamesProvider>
    </ConfigProvider>
  );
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
