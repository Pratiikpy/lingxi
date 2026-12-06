/**
 * HB2-2 (Half B batch 2, a11y on the fork with a founder made): each founder's card on the wall had its two links,
 * "Proof" and "On X Layer", drawn as 20 px lines of text, so a finger aiming at one landed on the card's words. They
 * are now each a 44 px touch target, as every other control on the site (R9).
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

describe("the founders' wall's links (HB2-2)", () => {
  it("makes each card's link a 44 px touch target", () => {
    const d = rulesFor(".fw-links a").join(";");
    expect(d).toMatch(/min-height:\s*44px/);
    expect(d).toMatch(/min-width:\s*44px/);
    expect(d).toMatch(/display:\s*inline-flex/);
  });
});
