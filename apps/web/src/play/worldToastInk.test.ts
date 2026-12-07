/**
 * HB6-1 (journey 35 on the fork, the courtyard's ninth piece): the room's own message, "The courtyard's eight spaces are
 * full. Pick something up first.", and every other line the room says, was cream #fff7e8 on the brand sky #2f7fd6:
 * 3.8:1, under the 4.5:1 its 14px bold words need. The world toast now takes a deeper shade of the same blue.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./play.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const tokens = readFileSync(new URL("../styles/tokens.css", import.meta.url), "utf8");

/** The value of `prop` in the first rule whose selector list is exactly `selector`. */
function declared(selector: string, prop: string): string {
  const rule = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => m[1]!.trim() === selector);
  const v = rule ? new RegExp(String.raw`(?:^|;)\s*${prop}:\s*([^;]+);`).exec(rule[2]!)?.[1]?.trim() : undefined;
  if (!v) throw new Error(`${selector} sets no ${prop}`);
  return v;
}
/** A colour, a var() followed to its light-root value in tokens.css. */
const colour = (v: string): string => {
  const ref = /^var\(--([\w-]+)\)$/.exec(v);
  if (!ref) return v;
  return colour(new RegExp(String.raw`--${ref[1]}:\s*([^;]+);`).exec(tokens)![1]!.trim());
};
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe("the room's message reads (HB6-1)", () => {
  it("the world toast's words read at 4.5:1 on its own ground", () => {
    const ink = colour(declared(".toast", "color"));
    const ground = colour(declared(".world-toast", "background"));
    expect(contrast(ink, ground)).toBeGreaterThanOrEqual(4.5);
  });
});
