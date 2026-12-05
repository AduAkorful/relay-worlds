import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}

const root = join(process.cwd(), "src");
const source = files(root);

describe("frontend source bounds", () => {
  it("stays inside this app", () => {
    const problems: string[] = [];
    for (const path of source) {
      const text = readFileSync(path, "utf8");
      const rel = path.slice(root.length + 1);
      if (/\bdemo\b/i.test(text)) problems.push(`${rel} contains demo wording`);
      if (/\.test\.tsx?$/.test(rel)) problems.push(`${rel} is a test; tests live in tests/`);
      if (/g1[a-z0-9]{6,}/.test(text)) problems.push(`${rel} contains an address`);
      const withoutHelpLinks = text.replaceAll("https://adena.app/", "").replaceAll("https://docs.gno.land/users/third-party-wallets/", "");
      if (/https?:\/\//.test(withoutHelpLinks)) problems.push(`${rel} contains a URL`);
      if (/from ["'](?!\.|@fontsource|@noble\/(curves|hashes)\/|gsap|qrcode-generator["']|react)/.test(text)) problems.push(`${rel} imports outside this app`);
      if (/from ["'][^"']*(prototype|\/realms)/.test(text)) problems.push(`${rel} imports the prototype or the realms`);
    }
    expect(problems).toEqual([]);
  });
});

describe("Orchard under reduced motion", () => {
  it("stops every animation the hillside scene uses", () => {
    const css = readFileSync(join(root, "worlds", "orchard.css"), "utf8");
    const reduce = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    for (const name of [".orchard-grow", ".orchard-end", ".orchard-float", ".orchard-ripple", ".orchard-flake", ".orchard-ghost.is-pending", ".orchard-spot.can .orchard-ring"]) {
      expect(reduce, name).toContain(name);
    }
  });
});
