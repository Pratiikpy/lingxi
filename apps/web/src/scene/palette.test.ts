/**
 * Plan 47 A3: one function chooses a pet's colours. A founder number draws its line's dawn palette, anything else the
 * line's everyday one; and no screen reaches a line's colours any other way, so a pet can never be drawn without its
 * founder number being asked about.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { CORAL, FOUNDER_OF, SKY, SUNNY } from "@lingxi/art";
import { asLine, paletteOf } from "./palette";

describe("paletteOf (plan 47 A3)", () => {
  it("draws a line's everyday colours for a pet with no founder number", () => {
    expect(paletteOf("gentle")).toBe(CORAL);
    expect(paletteOf("bold", 0)).toBe(SUNNY);
    expect(paletteOf("curious", null)).toBe(SKY);
  });
  it("draws a founder in its own line's dawn colours, whatever its number", () => {
    for (const line of ["gentle", "bold", "curious"] as const)
      for (const n of [1, 7, 419]) expect(paletteOf(line, n)).toBe(FOUNDER_OF[line]);
  });
  it("never treats a negative or broken number as a founder", () => {
    expect(paletteOf("gentle", -1)).toBe(CORAL);
    expect(paletteOf("gentle", Number.NaN)).toBe(CORAL);
  });
  it("reads an unknown line from elsewhere as gentle", () => {
    expect(asLine("bold")).toBe("bold");
    expect(asLine("dragon")).toBe("gentle");
  });
});

const src = join(__dirname, "..");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === "node_modules" ? [] : files(p);
    return /\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
  });

/** Files that draw no one's pet, so no founder number applies: each with its reason. */
const NO_ONES_PET: Record<string, string> = {
  "landing/LandingScenes.tsx": "the landing's illustrations: example pets, not a player's",
  "play/Album.tsx": "the album's visitors, the world's own characters in their named colours",
};

describe("every screen draws a starter line's pet through paletteOf", () => {
  it("no file outside palette.ts names the old table or picks a line's palette by hand", () => {
    const hits: string[] = [];
    for (const f of files(src)) {
      const rel = relative(src, f).split("\\").join("/");
      if (rel === "scene/palette.ts" || NO_ONES_PET[rel]) continue;
      const text = readFileSync(f, "utf8");
      if (/\bPALETTE_OF\b/.test(text)) hits.push(`${rel}: PALETTE_OF`);
      // a line's own palette chosen without paletteOf: CORAL, SUNNY and SKY together are that table
      if (/\bCORAL\b/.test(text) && /\bSUNNY\b/.test(text) && /\bSKY\b/.test(text))
        hits.push(`${rel}: the three line palettes`);
    }
    expect(hits).toEqual([]);
  });
});
