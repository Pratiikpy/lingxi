/**
 * R96: the game's controls meet its own 44 px rule. A select cannot carry the touch area the small buttons have (an
 * `::after` drawn round them): a browser draws no pseudo-elements on a select, so a select reaches 44 px only by being
 * drawn that size. The review found the Mind sandbox's at 34 px; the rule builder's were 40, the pet letter's about 36,
 * and the sitting and chain panels' set none. And "Back to the list" (R72) was drawn 32 px, not its intended 36: the
 * quests sheet's `.btn.small-btn` outranked its one-class rule.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const src = join(import.meta.dirname, "..", "apps", "web", "src");
const css = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return css(p);
    return p.endsWith(".css") ? [p] : [];
  });

/** Every rule of a stylesheet, as its selector list and its body (comments dropped; no nesting in these files). */
const rules = (text: string): Array<{ selector: string; body: string }> =>
  [...text.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: m[1]!.trim(),
    body: m[2]!,
  }));

describe("the game's controls are at least 44 px (R96)", () => {
  it("every select in the game is drawn at least 44 px tall", () => {
    const play = readFileSync(join(src, "play", "play.css"), "utf8");
    expect(play, "a rule for every select in the game").toMatch(/(^|\n)select \{\s*min-height: 44px;/);
    const short: string[] = [];
    for (const f of css(src))
      for (const { selector, body } of rules(readFileSync(f, "utf8"))) {
        if (!selector.split(",").some((s) => /(^|[\s>+~])select(?![\w-])/.test(s.trim()))) continue;
        for (const m of body.matchAll(/(?:^|;|\s)(min-height|height):\s*(\d+)px/g))
          if (Number(m[2]) < 44) short.push(`${relative(src, f).replaceAll("\\", "/")}: ${selector} ${m[1]} ${m[2]}px`);
      }
    expect(short).toEqual([]);
  });

  it('"Back to the list" is drawn at its own size, whatever sheet styles have loaded', () => {
    const play = readFileSync(join(src, "play", "play.css"), "utf8");
    // three classes, so the quests sheet's two-class .btn.small-btn (32 px) cannot outrank it
    expect(play).toMatch(/\.btn\.small-btn\.me-part-back \{[^}]*min-height: 36px;/);
  });
});
