/**
 * P47-17 (journey 33 in desktop, light, Chinese): the Decorate shelf's prices ("40 金币") are 10.5 px coral on the
 * shop tiles' lavender tint, #b34624 on #ede4fa, 4.47:1, under the 4.5:1 small text needs; the coral was chosen against
 * the light card (P5), not the tint the shop tiles stand on. On a shop tile the price is now the coral deepened towards
 * the theme's ink, which reads on the tint in both themes.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const tokens = read("../styles/tokens.css");
const decor = read("./decor.css");

/** A token's value in each theme block of tokens.css (light root, dark media query, dark data-theme), var()s followed. */
function token(name: string, block: number): string {
  const all = [...tokens.matchAll(new RegExp(`--${name}:\\s*([^;]+);`, "g"))].map((m) => m[1]!.trim());
  const v = all[Math.min(block, all.length - 1)]!;
  const ref = /^var\(--([\w-]+)\)$/.exec(v);
  return ref ? token(ref[1]!, block) : v;
}
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex)
    .map((c) => c / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};
/** `color-mix(in srgb, a p%, b)` as the browser computes it. */
const mix = (a: string, b: string, p: number) =>
  "#" +
  rgb(a)
    .map((x, i) => Math.round(x * p + rgb(b)[i]! * (1 - p)))
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");

describe("the Decorate shelf's prices read on the shop tiles (P47-17)", () => {
  it("a shop tile's price is the coral deepened towards the ink, at 4.5:1 on the tint in every theme", () => {
    const rule = [...decor.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) =>
      m[1]!.split(",").some((s) => s.trim() === ".decor-piece.shop small"),
    );
    const m = /color:\s*color-mix\(in srgb,\s*var\(--coral-ink\)\s*(\d+)%,\s*var\(--ink\)\)/.exec(rule?.[2] ?? "");
    expect(m, "the shop tile's price takes its own colour").not.toBeNull();
    const p = Number(m![1]) / 100;
    for (const block of [0, 1, 2])
      expect(
        contrast(mix(token("coral-ink", block), token("ink", block), p), token("tint", block)),
        `theme block ${block}`,
      ).toBeGreaterThanOrEqual(4.5);
  });
});
