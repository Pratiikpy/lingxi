/**
 * HB4-6 (Half B batch 4, journey 26 on the fork): the Pet page's waiting line read "Taping out its new mind......": the
 * words ended in "..." and the line's own animated dots (`thinking-dots`) added up to three more. Words drawn with the
 * animated dots end without dots of their own, in both languages, and the friend's sitting panel shows its waiting line
 * with the same moving dots as the owner's.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "../i18n/strings.en";
import { zh } from "../i18n/strings.zh";

/** Every string the game draws followed by the animated dots (ChainPanel's busy line, Ways' thinking line). */
const DOTTED = [
  "chain.connecting",
  "chain.hatching",
  "chain.saving",
  "chain.taping",
  "auto.saving",
  "teach.thinking",
] as const;

describe("waiting words and the animated dots after them (HB4-6)", () => {
  it("end without dots of their own, so the line never shows more than the three that move", () => {
    for (const [lang, table] of [
      ["en", en],
      ["zh", zh],
    ] as const)
      for (const key of DOTTED) {
        const text = (table as Record<string, string>)[key];
        expect(text, `${lang} ${key}`).toBeTruthy();
        expect(text, `${lang} ${key}`).not.toMatch(/(\.|…|。)\s*$/);
      }
  });
  it("draws every busy line of the Pet page's X Layer card with the moving dots", () => {
    const src = readFileSync(new URL("./ChainPanel.tsx", import.meta.url), "utf8");
    const lines = [...src.matchAll(/\{busyText && \(?\s*<p className="([^"]*)"/g)].map((m) => m[1]!);
    expect(lines.length).toBeGreaterThanOrEqual(2);
    for (const cls of lines) expect(cls).toContain("thinking-dots");
  });
});
