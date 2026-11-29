/** A85: one rule for whether a site serves this commit, for the status check and the claims check alike. */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import {
  README_IMAGE_INPUTS,
  SITE_INPUTS,
  copyIsNamed,
  currentness,
  parseBuild,
  readmeCopyCommit,
} from "./lib/sites.mts";

const head = "b".repeat(40);
const old = "a".repeat(40);

describe("whether a site is current (A85)", () => {
  it("built from this commit, it is current", () => {
    expect(currentness({ commit: head, dirty: false, builtAt: "now" }, head, () => false).current).toBe(true);
  });

  it("built from an older commit, it is current only when nothing it is made of changed since", () => {
    expect(currentness({ commit: old, dirty: false, builtAt: "then" }, head, () => true).current).toBe(true);
    const stale = currentness({ commit: old, dirty: false, builtAt: "then" }, head, () => false);
    expect(stale).toEqual({
      current: false,
      why: `serves ${old.slice(0, 12)}, and what it is built from changed since: redeploy`,
    });
  });

  it("built from uncommitted changes, it is never current", () => {
    expect(currentness({ commit: head, dirty: true, builtAt: "now" }, head, () => true).current).toBe(false);
  });

  it("reads a build.json, and refuses one with no commit", () => {
    expect(parseBuild(JSON.stringify({ commit: head, dirty: false, builtAt: "x" }))).toEqual({
      commit: head,
      dirty: false,
      builtAt: "x",
    });
    expect(parseBuild("{}")).toBe("build.json has no commit");
  });
});

describe("the README names the build the on-chain copy holds", () => {
  const readme = "| DeWEB | published 2026-11-28 from commit 75cae5c; the live site has had fixes since |";
  it("reads the commit the README gives", () => {
    expect(readmeCopyCommit(readme)).toBe("75cae5c");
    expect(readmeCopyCommit("published once, with the hand-in build")).toBeNull();
  });
  it("holds the copy's build.json to it: that commit, never with uncommitted changes", () => {
    const at = "2026-11-28T06:00:00Z";
    expect(copyIsNamed({ commit: "75cae5cf0585aa", dirty: false, builtAt: at }, "75cae5c")).toBe(true);
    expect(copyIsNamed({ commit: "ef84bc621b49aa", dirty: false, builtAt: at }, "75cae5c")).toBe(false);
    expect(copyIsNamed({ commit: "75cae5cf0585aa", dirty: true, builtAt: at }, "75cae5c")).toBe(false);
  });
});

describe("the README's images are judged by what they show (status check)", () => {
  const root = join(import.meta.dirname, "..");
  const web = join(root, "apps", "web", "src");
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx|css)$/.test(n) ? [p] : [];
    });

  it("leave out only the landing's own page", () => {
    expect(README_IMAGE_INPUTS.slice(0, SITE_INPUTS.length)).toEqual(SITE_INPUTS);
    expect(README_IMAGE_INPUTS.slice(SITE_INPUTS.length)).toEqual([
      ":(exclude)apps/web/src/landing",
      ":(exclude)apps/web/index.html",
    ]);
  });

  it("no image is taken from the landing", () => {
    for (const script of ["readme-shots.mts", "readme-phones.mts"]) {
      const text = readFileSync(join(root, "scripts", script), "utf8");
      const paths = [...text.matchAll(/(?:path: |\$\{SITE\})["'`]?(\/[^"'`\s]*)/g)].map((m) => m[1]!);
      expect(paths.length, script).toBeGreaterThan(0);
      for (const p of paths)
        expect(p === "/" || p.startsWith("/index") || p.startsWith("/#"), `${script}: ${p}`).toBe(false);
    }
  });

  it("no page but the landing imports the landing's files", () => {
    const outside = files(web).filter((f) => !relative(web, f).startsWith("landing"));
    const using = outside.filter((f) => /from ["'][./]+(?:\.\.\/)*landing\//.test(readFileSync(f, "utf8")));
    expect(using.map((f) => relative(web, f))).toEqual([]);
  });
});
