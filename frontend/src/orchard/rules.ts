// A port of realms/lib/orchard/rules.gno, checked against realms/lib/orchard/fixtures.txt.
// The page uses it only to show what a planting would do before it is signed.
// The chain's Hillside read is the only score.
import type { Hillside, Season, Tree } from "../chain/orchard";

/** What the rules need to know about one mound. A decoded `Mound` is one. */
export type Plot = { tree: Tree | ""; paths: number[]; wet: boolean; dried: boolean; frostbit: boolean };

/** Beside running water now. */
export function byStream(plot: Plot): boolean {
  return plot.wet && !plot.dried;
}

/**
 * What each mound yields now, and -1 for an empty mound, as `orchard.Grown` does.
 * An apple grows 3 by the stream and 1 elsewhere. A cherry grows 1 for each planted
 * neighbour, halved for good once frost bites it. A pine grows 4 with no planted
 * neighbour, otherwise 1. A hive grows nothing, and apples and cherries next to one grow double.
 */
export function yields(plots: Plot[]): number[] {
  return plots.map((plot) => {
    if (plot.tree === "") return -1;
    let near = 0;
    let hive = false;
    for (const j of plot.paths) {
      if (plots[j]!.tree !== "") near++;
      if (plots[j]!.tree === "hive") hive = true;
    }
    let grown = 0;
    if (plot.tree === "apple") grown = byStream(plot) ? 3 : 1;
    if (plot.tree === "cherry") grown = plot.frostbit ? Math.floor(near / 2) : near;
    if (plot.tree === "pine") grown = near === 0 ? 4 : 1;
    if (hive && (plot.tree === "apple" || plot.tree === "cherry")) grown *= 2;
    return grown;
  });
}

/** The harvest: everything the hillside yields now. */
export function total(plots: Plot[]): number {
  return yields(plots).reduce((sum, v) => sum + Math.max(0, v), 0);
}

/** A season's weather on a copy of the plots, with the realm's report, as `orchard.Strike` does. */
export function strike<P extends Plot>(plots: P[], season: Season): { plots: P[]; report: string } {
  const next = plots.map((plot) => ({ ...plot }));
  if (season.weather === "frost") {
    let bit = 0;
    let safe = 0;
    for (const i of season.hits) {
      const plot = next[i]!;
      if (plot.tree !== "cherry" || plot.frostbit) continue;
      if (plot.paths.some((j) => next[j]!.tree === "pine")) {
        safe++;
        continue;
      }
      plot.frostbit = true;
      bit++;
    }
    let report = `Frost settled on ${season.place}.`;
    if (bit === 0 && safe === 0) return { plots: next, report: `${report} No cherries were there to harm.` };
    if (bit > 0) report += ` ${count(bit, "cherry", "cherries")} lost half ${bit === 1 ? "its" : "their"} cherries.`;
    if (safe > 0) report += ` ${count(safe, "cherry was", "cherries were")} sheltered by a pine.`;
    return { plots: next, report };
  }
  if (season.weather === "flood") {
    let gone = 0;
    for (const i of season.hits) {
      const plot = next[i]!;
      if (plot.tree === "hive" && byStream(plot)) {
        plot.tree = "";
        gone++;
      }
    }
    const head = `The stream flooded at ${season.place}.`;
    return { plots: next, report: gone === 0 ? `${head} No hives were in its way.` : `${head} ${count(gone, "hive was", "hives were")} washed away.` };
  }
  if (season.weather === "drought") {
    let dry = 0;
    for (const i of season.hits) {
      if (!next[i]!.dried) {
        next[i]!.dried = true;
        dry++;
      }
    }
    return { plots: next, report: `Drought dried the stream at ${season.place}. ${count(dry, "mound is", "mounds are")} no longer by the stream.` };
  }
  return { plots: next, report: "Fair weather. The hillside rested." };
}

export type Preview = {
  /** The harvest before, and right after this planting. */
  before: number;
  planted: number;
  /** What the planted tree grows. */
  grows: number;
  /** Each other mound whose yield the planting changes, with the change. */
  neighbours: { mound: number; change: number }[];
  /** This season's weather, when this planting ends the season. */
  weather: { report: string; harvest: number; changed: number[] } | null;
};

/**
 * What planting `tree` on `mound` would do, for the seat that plants next. It is arithmetic
 * on what the read already shows. The next read is what counts.
 */
export function preview(hillside: Hillside, tree: Tree, mound: number): Preview {
  const now = hillside.mounds;
  if (mound < 0 || mound >= now.length || now[mound]!.tree !== "") throw new Error("That mound is not free.");
  const was = yields(now);
  const after = now.map((plot, i) => (i === mound ? { ...plot, tree } : plot));
  const grown = yields(after);
  const neighbours = grown
    .map((v, i) => ({ mound: i, change: Math.max(0, v) - Math.max(0, was[i]!) }))
    .filter((row) => row.mound !== mound && row.change !== 0);
  // The second planting of a season ends it, and the almanac's weather strikes.
  let weather: Preview["weather"] = null;
  if (hillside.turn % 2 === 1) {
    const struck = strike(after, hillside.almanac[hillside.season - 1]!);
    const later = yields(struck.plots);
    weather = {
      report: struck.report,
      harvest: total(struck.plots),
      changed: later.map((v, i) => (v !== grown[i] || struck.plots[i]!.tree !== after[i]!.tree ? i : -1)).filter((i) => i >= 0),
    };
  }
  return { before: total(now), planted: total(after), grows: Math.max(0, grown[mound]!), neighbours, weather };
}

function count(n: number, one: string, many: string): string {
  return n === 1 ? `1 ${one}` : `${n} ${many}`;
}
