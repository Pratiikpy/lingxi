/**
 * The build's names guard scans its output without the bundler's content hashes: their eight random characters once
 * held a short banned word by chance (CI, 2026-12-01, the landing's entry script), failing a release over no name at
 * all. Only the hash goes; every name someone chose is still scanned.
 */
import { describe, expect, it } from "vitest";
import { hasBannedName, scanNames, withoutBuildHashes } from "../src/names";

const HASH_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";

/**
 * A content hash that spells a banned word by chance, found by trying hashes from a fixed seed (so the test never
 * writes one out, and finds the same one every run).
 */
function unluckyHash(): string {
  // mulberry32: a small 32-bit generator, exact in JavaScript's integer arithmetic
  let seed = 7;
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
  for (let tries = 0; tries < 2_000_000; tries++) {
    let h = "";
    for (let k = 0; k < 8; k++) h += HASH_CHARS[next() % HASH_CHARS.length];
    // a capital, so it reads as a hash, as the bundler's almost always do
    if (/[A-Z]/.test(h) && hasBannedName(`index-${h}.js`)) return h;
  }
  throw new Error("no unlucky hash found");
}

describe("the build's content hashes, left out of the names guard", () => {
  it("a hash that spells a banned word by chance no longer fails the build", () => {
    const name = `assets/index-${unluckyHash()}.js`;
    expect(hasBannedName(name), "the random hash does trip the plain scan").toBe(true);
    expect(withoutBuildHashes(name)).toBe("assets/index.js");
    expect(hasBannedName(withoutBuildHashes(name))).toBe(false);
    const html = `<script type="module" crossorigin src="./${name}"></script>`;
    expect(scanNames(withoutBuildHashes(html))).toEqual([]);
  });

  it("takes out only an eight-character hash before a file's extension", () => {
    expect(withoutBuildHashes("Arena-_jGmNzCh.js BrainView-87TZ56Bb.js main-C9F-uUZD.css")).toBe(
      "Arena.js BrainView.js main.css",
    );
    expect(withoutBuildHashes("baloo-2-latin-wght-normal-CB8ImXRM.woff2")).toBe("baloo-2-latin-wght-normal.woff2");
    // a chosen name is left whole: a short word, an eight-letter word, and a hash-like run with no file after it
    expect(withoutBuildHashes("room65a-island.png")).toBe("room65a-island.png");
    expect(withoutBuildHashes("the-everyday.json")).toBe("the-everyday.json");
    expect(withoutBuildHashes("pet-ABCDEFGH is here")).toBe("pet-ABCDEFGH is here");
  });
});
