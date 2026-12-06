/**
 * HB2-4 (Half B batch 2, a11y on the fork with a founder made): the proof page's founder row linked the egg's purchase
 * and its use on the explorer as two 15 px lines one under the other, so a tap aimed at one landed on the other. Each
 * is now a 44 px touch target (R9).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./verify.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const facts = readFileSync(new URL("./PetFacts.tsx", import.meta.url), "utf8");

function rulesFor(selector: string): string[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1]!.split(",").some((s) => s.trim() === selector))
    .map((m) => m[2]!);
}

describe("the founder row's transaction links (HB2-4)", () => {
  it("gives each transaction link a 44 px touch target", () => {
    const d = rulesFor(".v-txlink").join(";");
    expect(d).toMatch(/min-height:\s*44px/);
    expect(d).toMatch(/display:\s*inline-flex/);
  });
  it("draws the founder row's links with it", () => {
    expect(facts).toMatch(/className="mono v-txlink"/);
  });
});
