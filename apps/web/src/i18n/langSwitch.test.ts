/**
 * HB3-8 (frame test, Half B batch 3): the game's language switch says it is Chinese (`lang="zh-CN"`), but the switches
 * on the site's pages (the landing, the proof page, the info pages, the tree, the founders' wall, the numbers, the
 * agents' page, the handheld page) carried no `lang`, so a screen reader read 中文 with the English voice. This reads
 * every page of the web build and fails any 中文/EN switch whose button does not name the language of its own label.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.tsx$/.test(n) && !/\.test\.tsx$/.test(n) ? [p] : [];
  });
}

/** A switch's label: 中文 when the page is in English, EN when it is in Chinese (either way round). */
const LABEL = /\?\s*"(中文|EN)"\s*:\s*"(中文|EN)"/g;

/** Each switch in the sources: its file, and its button from the opening tag to the label. */
function switches(): Array<{ file: string; tag: string }> {
  const found: Array<{ file: string; tag: string }> = [];
  for (const file of sources(SRC)) {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(LABEL)) {
      const open = text.lastIndexOf("<button", m.index);
      if (open < 0) continue;
      // from the button's opening to its label: its attributes
      found.push({ file: relative(SRC, file).replaceAll("\\", "/"), tag: text.slice(open, m.index) });
    }
  }
  return found;
}

describe("the 中文/EN switches name the language of their label (HB3-8)", () => {
  const all = switches();

  it("finds the switches of the game and of every site page", () => {
    const files = new Set(all.map((s) => s.file));
    for (const page of ["landing/LandingApp.tsx", "verify/VerifyApp.tsx", "info/InfoApp.tsx", "tree/TreeApp.tsx"])
      expect(files, page).toContain(page);
  });

  it("each switch's button carries a lang that follows its label: zh-CN for 中文, en for EN", () => {
    const missing = all.filter((s) => !/\blang=\{[^}]*"zh-CN"[^}]*\}/.test(s.tag) || !/"en"/.test(s.tag));
    expect(missing.map((s) => s.file)).toEqual([]);
  });
});
