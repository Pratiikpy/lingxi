/**
 * P47-12 (journey 33 in phone, dark, Chinese): the Pet page's warning line, "生病了，给它吃点药吧" (the pet is ill), was
 * #c2410c on the dark card #231c3d, 3.1:1, under the 4.5:1 small text needs, and every warning line drawn in the same
 * orange on a card that follows the theme read the same. They now take the theme's warning ink, which is that orange on
 * the light card and the dark theme's coral on the dark one.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const tokens = read("../styles/tokens.css");

/** The declarations of every rule whose selector list names `selector` in `css`. */
function rulesFor(css: string, selector: string): string[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1]!.split(",").some((s) => s.trim() === selector))
    .map((m) => m[2]!);
}

/** A token's value in each theme block of tokens.css: the light root, then the two dark blocks. */
function tokenIn(name: string): string[] {
  return [...tokens.matchAll(new RegExp(`--${name}:\\s*([^;]+);`, "g"))].map((m) => m[1]!.trim());
}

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
/** A colour as the dark theme resolves it: a var() is followed through the dark blocks. */
const darkColour = (v: string): string => {
  const ref = /^var\(--([\w-]+)\)$/.exec(v);
  return ref ? darkColour(tokenIn(ref[1]!).at(-1)!) : v;
};

describe("warning lines read in both themes (P47-12)", () => {
  const uses: Array<[string, string]> = [
    ["./play.css", ".rows dd.warn"],
    ["./play.css", ".pl-send .warn"],
    ["./family.css", ".fam-card .warn"],
    ["./family.css", ".fam-consents .warn"],
    ["./games.css", ".games .warn"],
    ["./arena.css", ".sp-coach .sp-warn"],
    // HB6-2: a low meter's word ("low", "低") was the brand coral, 2.5:1 on the light card (journey 35's layout probe)
    ["./play.css", ".meter.low .meter-head span"],
  ];
  for (const [file, selector] of uses)
    it(`${selector} takes the theme's warning ink`, () => {
      expect(rulesFor(read(file), selector).some((d) => /color:\s*var\(--warn-ink\)/.test(d))).toBe(true);
    });

  it("the warning ink is set in every theme block and reads at 4.5:1 on each theme's card", () => {
    const ink = tokenIn("warn-ink");
    expect(ink, "light root, dark media query, dark data-theme").toHaveLength(3);
    const card = tokenIn("card");
    expect(contrast(ink[0]!, card[0]!)).toBeGreaterThanOrEqual(4.5);
    for (const i of [1, 2]) expect(contrast(darkColour(ink[i]!), card[i]!)).toBeGreaterThanOrEqual(4.5);
  });
});
