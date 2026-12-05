// Orchard's rules in words, at the point of choice (plan 34 O1): what each seed does, and why a
// planting grows what the rules port says it will. Arithmetic on the read; the next read counts.
import type { Hillside, Tree } from "../chain/orchard";
import { byStream, yields, type Preview } from "./rules";
import { TREE_NAME } from "./scene";

/** Each tree's rule in one line, for its seed packet and How to play. */
export const TREE_RULE: Record<Tree, string> = {
  apple: "3 by the stream, 1 elsewhere.",
  cherry: "1 for each planted neighbour.",
  pine: "4 alone, 1 with anything planted beside it.",
  hive: "Grows nothing. Doubles the apples and cherries beside it.",
};

const UNIT: Record<Tree, [string, string]> = { apple: ["apple", "apples"], cherry: ["cherry", "cherries"], pine: ["cone", "cones"], hive: ["", ""] };

/** What a tree yields, in words: "3 apples", or for a hive what it does instead. */
export function yieldWords(tree: Tree, n: number): string {
  if (tree === "hive") return "nothing itself";
  return `${n} ${UNIT[tree][n === 1 ? 0 : 1]}`;
}

const lower = (tree: Tree) => TREE_NAME[tree].toLowerCase();
const plural = (tree: Tree, n: number) => (n === 1 ? lower(tree) : tree === "cherry" ? "cherries" : `${lower(tree)}s`);

/** Why the planted tree grows what it grows, in one sentence. */
function grownBecause(h: Hillside, tree: Tree, mound: number, grows: number): string {
  const plot = h.mounds[mound]!;
  const near = plot.paths.filter((j) => h.mounds[j]!.tree !== "").length;
  const hive = plot.paths.some((j) => h.mounds[j]!.tree === "hive");
  const doubled = hive ? ", doubled by the hive beside it" : "";
  if (tree === "apple") {
    return `An apple here grows ${yieldWords(tree, grows)}: ${byStream(plot) ? "it's by the stream" : "it's away from the stream (3 by the stream)"}${doubled}.`;
  }
  if (tree === "cherry") {
    if (near === 0) return "A cherry here grows nothing yet: 1 for each planted neighbour, and none is planted.";
    return `A cherry here grows ${yieldWords(tree, grows)}: 1 for each planted neighbour, and it has ${near}${doubled}.`;
  }
  if (tree === "pine") {
    return near === 0
      ? `A pine here grows ${yieldWords(tree, grows)}: nothing is planted beside it.`
      : `A pine here grows ${yieldWords(tree, grows)}: something is planted beside it (4 alone).`;
  }
  const fed = plot.paths.filter((j) => h.mounds[j]!.tree === "apple" || h.mounds[j]!.tree === "cherry").length;
  return fed === 0
    ? "A hive grows nothing itself, and no apple or cherry is beside it yet."
    : `A hive grows nothing itself. It doubles the ${fed === 1 ? "tree" : `${fed} trees`} beside it that ${fed === 1 ? "bears" : "bear"} fruit.`;
}

/** Why a neighbour's yield changes when `planted` goes in beside it. */
function changedBecause(kind: Tree, planted: Tree, many: boolean): string {
  const it = many ? "them" : "it";
  if (planted === "hive" && kind === "cherry") return `one more planted neighbour, and the hive doubles ${it}`;
  if (planted === "hive" && kind === "apple") return `the hive doubles ${it}`;
  if (kind === "cherry") return "one more planted neighbour";
  if (kind === "pine") return many ? "they're no longer alone" : "it's no longer alone";
  return "";
}

/** The planted tree's sentence, then one per kind of neighbour whose yield changes, with the reason. */
export function explainPlanting(h: Hillside, tree: Tree, mound: number, p: Preview): string[] {
  const was = yields(h.mounds);
  const after = yields(h.mounds.map((m, i) => (i === mound ? { ...m, tree } : m)));
  const lines = [grownBecause(h, tree, mound, p.grows)];
  const groups = new Map<string, { kind: Tree; from: number; to: number; count: number }>();
  for (const n of p.neighbours) {
    const kind = h.mounds[n.mound]!.tree as Tree;
    const from = Math.max(0, was[n.mound]!), to = Math.max(0, after[n.mound]!);
    const key = `${kind}|${from}|${to}`;
    const group = groups.get(key);
    if (group) group.count++;
    else groups.set(key, { kind, from, to, count: 1 });
  }
  for (const { kind, from, to, count } of groups.values()) {
    const who = count === 1 ? `The ${lower(kind)} next to it` : `${count} ${plural(kind, count)} next to it`;
    const verb = to > from ? (count === 1 ? "grows" : "each grow") : (count === 1 ? "drops" : "each drop");
    const why = changedBecause(kind, tree, count > 1);
    lines.push(`${who} ${verb} from ${from} to ${yieldWords(kind, to)}${why ? `: ${why}` : ""}.`);
  }
  return lines;
}

/** The whole preview in sentences, for the panel and the confirm sheet. */
export function previewLines(h: Hillside, tree: Tree, mound: number, p: Preview): string[] {
  const lines = explainPlanting(h, tree, mound, p);
  lines.push(`Harvest ${p.before} → ${p.planted}.`);
  if (p.weather) lines.push(`Then this season's weather: ${p.weather.report} Harvest ${p.weather.harvest}.`);
  return lines;
}
