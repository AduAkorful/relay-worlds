// Copies the realm word list into the player app. Run from frontend/: node scripts/sync-puzzle.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const source = join(here, "../../realms/lib/puzzle/words.txt");
const words = readFileSync(source, "utf8").trim().split(/\n/).filter(Boolean);
const outDir = join(here, "../src/lantern/generated");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "words.ts"), `export const WORDS: string[] = ${JSON.stringify(words)};\n`);
console.log(`wrote ${words.length} words`);
