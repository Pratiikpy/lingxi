/**
 * F8 (journey 32 pictures, 2026-12-05): on the egg screen the founder card's small lines ("Open to everyone until…",
 * "Already have an egg? Check my wallet") were set at the page's body size, because the size of `.small` lives in the
 * game's play.css, which a first visit's egg screen has not loaded. The founder stylesheet, which every founder screen
 * loads, now sets them itself.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./founders.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The declarations of every rule whose selector list names `selector`. */
function rulesFor(selector: string): string[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1]!.split(",").some((s) => s.trim() === selector))
    .map((m) => m[2]!);
}

describe("the founder screens' small lines (F8)", () => {
  for (const selector of [".founder-card .small", ".founder-confirm .small"])
    it(`sizes ${selector} in the founder stylesheet itself`, () => {
      expect(rulesFor(selector).some((d) => /font-size:\s*13px/.test(d))).toBe(true);
    });
});
