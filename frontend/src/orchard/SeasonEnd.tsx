// What sits over the hillside drawing (plan 34 O3, O4): the names of this year's weather places,
// the basket's number, and what one chain read changed. The weather plays over its own patch,
// each tree's change floats up, and the basket counts to the new harvest. React draws it, so a
// place name from the chain is escaped, and the scene's markup is not replaced while it plays.
import { useEffect, useState } from "react";
import type { Hillside, Weather } from "../chain/orchard";
import type { Layout, Spot } from "./layout";
import { basketAt } from "./scene";

/** One tree's change between two reads: its yield went up or down, or the tree is gone. */
export type Change = { mound: number; delta: number; gone: boolean };

/** What one read changed: the season whose weather struck (or null), each tree's change, and the harvest before and after. */
export type SeasonEnding = { id: number; season: number | null; weather: Weather | null; hits: number[]; changes: Change[]; from: number; to: number };

/** Each mound whose yield changed between two reads of the same hillside, and each tree the weather took. */
export function yieldChanges(prev: Hillside, now: Hillside): Change[] {
  const out: Change[] = [];
  now.mounds.forEach((m, i) => {
    const was = prev.mounds[i];
    if (!was) return;
    if (was.tree !== "" && m.tree === "") { out.push({ mound: i, delta: 0, gone: true }); return; }
    const delta = Math.max(0, m.grown) - (was.tree === "" ? 0 : Math.max(0, was.grown));
    if (delta !== 0) out.push({ mound: i, delta, gone: false });
  });
  return out;
}

/** The change a read shows, or null when it shows no new planting. */
export function endingOf(prev: Hillside, now: Hillside, id: number): SeasonEnding | null {
  if (now.turn <= prev.turn) return null;
  const struck = now.reports.length > prev.reports.length ? now.reports.length - 1 : null;
  const season = struck !== null ? now.almanac[struck] ?? null : null;
  return {
    id,
    season: struck,
    weather: season?.weather ?? null,
    hits: season?.hits ?? [],
    changes: yieldChanges(prev, now),
    from: prev.harvest,
    to: now.harvest,
  };
}

/** A place in this year's almanac: its name, where to write it, and the seasons whose weather strikes there. */
export type PlaceMark = { place: string; x: number; y: number; seasons: number[] };

/**
 * One label per place in the almanac, in the middle of the mounds it covers, kept apart from each other.
 * While the year runs only the places still to come are named; a finished hillside names them all.
 */
export function placeMarks(h: Hillside, L: Layout): PlaceMark[] {
  const byPlace = new Map<string, { hits: Set<number>; seasons: number[] }>();
  const from = h.seat === "" ? 0 : h.reports.length;
  h.almanac.forEach((w, k) => {
    if (k < from || w.weather === "fair" || !w.place || !w.hits.length) return;
    const entry = byPlace.get(w.place) ?? { hits: new Set<number>(), seasons: [] };
    w.hits.forEach((i) => entry.hits.add(i));
    entry.seasons.push(k);
    byPlace.set(w.place, entry);
  });
  const placed: [number, number][] = [];
  const out: PlaceMark[] = [];
  for (const [place, { hits, seasons }] of byPlace) {
    const spots = [...hits].map((i) => L.mounds[i]).filter((m): m is Spot => !!m);
    if (!spots.length) continue;
    const v = L.view;
    const x = Math.max(90, Math.min(v.w - 90, spots.reduce((a, m) => a + m.x, 0) / spots.length));
    // In the middle of the patch, which falls on the grass between its mounds; under a lone mound.
    const mid = spots.reduce((sum, m) => sum + m.y, 0) / spots.length;
    let y = Math.min(v.h - 34, spots.length === 1 ? spots[0]!.y + 32 * spots[0]!.s : mid + 12);
    while (placed.some(([px, py]) => Math.abs(px - x) < 220 && Math.abs(py - y) < 26)) y -= 26;
    placed.push([x, y]);
    out.push({ place, x, y, seasons });
  }
  return out;
}

const WEATHER_TINT: Record<Exclude<Weather, "fair">, string> = { frost: "#f3faff", flood: "#2f7fb0", drought: "#d8ae66" };

/** The harvest shown in the basket: it counts from `from` to `to` once `delay` has passed. */
function useCount(ending: SeasonEnding | null, harvest: number, reduced: boolean): number {
  const [shown, setShown] = useState(harvest);
  useEffect(() => {
    if (!ending || reduced || ending.from === ending.to) { setShown(harvest); return; }
    const { from, to } = ending;
    setShown(from);
    const delay = ending.weather && ending.weather !== "fair" ? 1100 : 500;
    const steps = Math.abs(to - from);
    const each = Math.max(40, Math.min(140, 900 / steps));
    let n = 0;
    let tick: ReturnType<typeof setInterval> | null = null;
    const start = setTimeout(() => {
      tick = setInterval(() => {
        n++;
        setShown(from + Math.sign(to - from) * n);
        if (n >= steps && tick) clearInterval(tick);
      }, each);
    }, delay);
    return () => { clearTimeout(start); if (tick) clearInterval(tick); };
  }, [ending?.id, harvest, reduced]); // eslint-disable-line react-hooks/exhaustive-deps
  return shown;
}

export function SeasonEndOverlay({ hillside, layout, ending, strong, reduced }: {
  hillside: Hillside;
  layout: Layout;
  ending: SeasonEnding | null;
  /** The almanac season the viewer points at or pinned, whose place label stands out. */
  strong: number | null;
  reduced: boolean;
}) {
  const v = layout.view, M = layout.mounds;
  const shown = useCount(ending, hillside.harvest, reduced);
  const basket = basketAt(layout);
  const marks = placeMarks(hillside, layout);
  const weather = ending?.weather && ending.weather !== "fair" ? ending.weather : null;
  const hit = ending ? ending.hits.map((i) => M[i]).filter((m): m is Spot => !!m) : [];
  const floatsAt = weather ? 1.0 : 0.45;
  return (
    <svg className="orchard-overlay" viewBox={`0 0 ${v.w} ${v.h}`} aria-hidden="true">
      <defs><filter id="or-end-soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="10" /></filter></defs>
      {marks.map((mark) => {
        const lit = strong !== null && mark.seasons.includes(strong);
        return (
          <text key={mark.place} className={`orchard-scenetext orchard-place${lit ? " is-lit" : ""}`} x={mark.x.toFixed(1)} y={mark.y.toFixed(1)} textAnchor="middle">
            {mark.place} · {mark.seasons.map((k) => k + 1).join(", ")}
          </text>
        );
      })}
      {ending && !reduced && (
        <g key={ending.id}>
          {weather && (
            <g className={`orchard-end orchard-end--${weather}`}>
              <g filter="url(#or-end-soft)" fill={WEATHER_TINT[weather]} className="orchard-end-tint">
                {hit.map((m, q) => <circle key={q} cx={m.x} cy={m.y - 14 * m.s} r={76 * m.s} />)}
              </g>
              {hit.map((m, q) => <WeatherAt key={q} weather={weather} m={m} q={q} />)}
            </g>
          )}
          {ending.changes.map((c, q) => {
            const m = M[c.mound];
            if (!m) return null;
            const text = c.gone ? "washed away" : `${c.delta > 0 ? "+" : "−"}${Math.abs(c.delta)}`;
            return (
              <g key={c.mound} transform={`translate(${m.x.toFixed(1)} ${(m.y - 96 * m.s).toFixed(1)})`}>
                <text
                  className={`orchard-scenetext orchard-float${c.delta < 0 || c.gone ? " is-loss" : ""}`}
                  textAnchor="middle"
                  fontSize={(c.gone ? 19 : 32) * Math.max(0.8, m.s)}
                  style={{ animationDelay: `${(floatsAt + q * 0.07).toFixed(2)}s` }}
                >{text}</text>
              </g>
            );
          })}
        </g>
      )}
      <text className={`orchard-basket-n${ending && !reduced && shown !== hillside.harvest ? " is-counting" : ""}`} x={basket.x} y={basket.y} textAnchor="middle">{shown}</text>
    </svg>
  );
}

/** The weather's own motion over one mound it strikes: falling flakes, rain and ripples, or cracks and shimmer. */
function WeatherAt({ weather, m, q }: { weather: Exclude<Weather, "fair">; m: Spot; q: number }) {
  const at = `translate(${m.x.toFixed(1)} ${m.y.toFixed(1)}) scale(${m.s.toFixed(2)})`;
  const lag = (n: number) => ({ animationDelay: `${(q * 0.08 + n).toFixed(2)}s` });
  if (weather === "frost") {
    return (
      <g transform={at}>
        {[-34, -8, 20, 40].map((x, f) => (
          <g key={f} transform={`translate(${x} ${-120 + (f % 2) * 18})`}>
            <path className="orchard-end-flake" style={lag(f * 0.12)} d="M-6 0h12M-3 -5.2l6 10.4M-3 5.2l6 -10.4" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
          </g>
        ))}
        <ellipse className="orchard-end-rime" style={lag(0.5)} cx="0" cy="2" rx="40" ry="13" fill="none" stroke="#ffffff" strokeWidth="3" />
      </g>
    );
  }
  if (weather === "flood") {
    return (
      <g transform={at}>
        {[-36, -18, 0, 18, 36].map((x, f) => (
          <g key={f} transform={`translate(${x} ${-130 + (f % 3) * 14})`}>
            <path className="orchard-end-rain" style={lag(f * 0.09)} d="M0 0 l-5 22" stroke="#d8eefa" strokeWidth="2.4" strokeLinecap="round" />
          </g>
        ))}
        {[0, 1].map((r) => <ellipse key={r} className="orchard-end-ring" style={lag(0.35 + r * 0.35)} cx="0" cy="4" rx="48" ry="16" fill="none" stroke="#cfe9f7" strokeWidth="2.4" />)}
      </g>
    );
  }
  return (
    <g transform={at}>
      <path className="orchard-end-crack" style={lag(0.2)} d="M-38 4 l10 -4 l7 5 l9 -6 l8 4 M6 2 l9 -5 l8 4 l14 -2 M-6 0 l-4 9" stroke="#8a5f30" strokeWidth="2.2" fill="none" strokeLinecap="round" pathLength={1} />
      {[-20, 0, 20].map((x, f) => (
        <g key={f} transform={`translate(${x} -24)`}>
          <path className="orchard-end-heat" style={lag(f * 0.15)} d="M0 0 q4 -6 0 -12 q-4 -6 0 -12" stroke="#fff1cf" strokeWidth="2" fill="none" strokeLinecap="round" />
        </g>
      ))}
    </g>
  );
}
