/**
 * HB2-3 (Half B batch 2, a11y on the fork with a founder made): the family tree's chosen pet had its links ("Check its
 * brain on the proof page", "Its hatching on the explorer", and a founder's "The founders' wall") drawn 20 to 23 px
 * tall, stacked against the lines around them, so a tap aimed at one landed on its neighbour. They are now each a 44 px
 * touch target (R9).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./tree.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

function rulesFor(selector: string): string[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1]!.split(",").some((s) => s.trim() === selector))
    .map((m) => m[2]!);
}

describe("the chosen pet's links on the family tree (HB2-3)", () => {
  it("makes every link about the chosen pet a 44 px touch target", () => {
    const d = rulesFor(".tl-chosen p a").join(";");
    expect(d).toMatch(/min-height:\s*44px/);
    expect(d).toMatch(/display:\s*inline-flex/);
  });
});
