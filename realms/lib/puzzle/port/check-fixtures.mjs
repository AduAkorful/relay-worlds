// Checks the TypeScript generator against fixtures.json.
// scripts/test-realms runs this. The Gno tests lock the same strings.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { generateCode, generateOrder, loadWords, openKey, puzzleVersion, seed, switchCount } from "./generate.ts";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const fixtures = JSON.parse(readFileSync(join(root, "fixtures.json"), "utf8"));
const words = loadWords(join(root, "words.txt"));
const salt = new TextEncoder().encode(fixtures.salt);

if (puzzleVersion(words) !== fixtures.puzzleVersion) {
  console.error("PuzzleVersion mismatch", puzzleVersion(words));
  process.exit(1);
}

for (const item of fixtures.cases) {
  const seedBytes = seed(salt, item.runID, item.floor);
  const code = generateCode(words, seedBytes, openKey(), item.tier, item.floor);
  const order = generateOrder(seedBytes, code.word, switchCount(item.tier, item.floor)).join(" ");
  if (code.text !== item.code || order !== item.order) {
    console.error("fixture mismatch", item.tier, code.text, order);
    process.exit(1);
  }
}

console.log("ok      puzzle fixtures");
