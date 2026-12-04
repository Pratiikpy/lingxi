/**
 * R94: every page's header behaves the same. The "Lingxi · 灵犀" name in a page's header goes home (index.html) on every
 * page; the handheld and the proof page sent it to the game instead. And on the privacy and terms pages the header is
 * as wide as the reading column under it, so its language button lines up with the cards (it sat 88 px past them).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const src = join(import.meta.dirname, "..", "apps", "web", "src");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return files(p);
    return p.endsWith(".tsx") && !p.endsWith(".test.tsx") ? [p] : [];
  });

describe("every page's header (R94)", () => {
  const brands = files(src).flatMap((f) =>
    [
      ...readFileSync(f, "utf8").matchAll(
        /<a\b[^>]*className="v-brand"[^>]*>|<a\b[^>]*href="[^"]*"[^>]*className="v-brand"[^>]*>/g,
      ),
    ].map((m) => ({ file: relative(src, f).replaceAll("\\", "/"), tag: m[0] })),
  );

  it("finds the pages' brand links (the React pages; circuits and the 404 page are plain HTML)", () => {
    expect(brands.map(({ file }) => file).sort()).toEqual([
      "agents/AgentsApp.tsx",
      "founders/FoundersApp.tsx",
      "handheld/HandheldApp.tsx",
      "info/InfoApp.tsx",
      "numbers/NumbersApp.tsx",
      "tree/TreeApp.tsx",
      "verify/VerifyApp.tsx",
    ]);
  });

  it("the brand goes home on every page", () => {
    expect(brands.filter(({ tag }) => !/href="index\.html"/.test(tag)).map(({ file }) => file)).toEqual([]);
  });

  it("on the privacy and terms pages the header is the reading column's width", () => {
    const css = readFileSync(join(src, "info", "info.css"), "utf8");
    // one rule caps every child of the page, the header among them, at the reading column's width
    expect(css).toMatch(/\.info > \* \{\s*max-width: 760px;/);
    expect(css).not.toMatch(/\.info > :not\(\.v-head\)/);
  });
});
