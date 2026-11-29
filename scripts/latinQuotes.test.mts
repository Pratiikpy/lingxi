/**
 * The final review: English text is set in Noto Sans SC's Latin, whose curly quotes are drawn full width (as Chinese
 * wants them), so English quotes stood apart with wide gaps. On an English page the quote marks come from a Latin face;
 * a Chinese page keeps its own. Measured in a browser: the English opening quote 8.3 px wide, against 22 px before.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "..", "apps", "web", "src", "styles", "tokens.css"), "utf8");

describe("quote marks in English are Latin ones", () => {
  it("a Latin face is declared for the curly quotes alone", () => {
    expect(css).toMatch(/font-family: "Lingxi Latin Quotes";[\s\S]{0,200}unicode-range: U\+2018-201F;/);
  });
  it("an English page puts it first in the body's faces, and a Chinese page does not", () => {
    expect(css).toMatch(/html:lang\(en\) \{\s*--body:\s*"Lingxi Latin Quotes", "Noto Sans SC"/);
    expect(css).toMatch(/--body: "Noto Sans SC"/);
  });
});

describe("quote marks in Chinese are full-width ones (R97)", () => {
  // the review: on a Chinese page, Pet School's "“有玩具要和朋友分享”" drew its quotes 5.3 px wide, the line being set
  // in --round, whose first face (Baloo 2) is a Latin one with narrow quotes
  it("a CJK face is declared for the curly quotes alone, from the faces Chinese text is set in", () => {
    expect(css).toMatch(
      /font-family: "Lingxi CJK Quotes";\s*src:\s*local\("Noto Sans SC"\), local\("Noto Sans CJK SC"\)[^;]*local\("Microsoft YaHei"\)[^;]*;\s*unicode-range: U\+2018-201F;/,
    );
  });
  it("a Chinese page puts it first in the rounded faces (labels follow them), and an English page does not", () => {
    expect(css).toMatch(/html:lang\(zh\) \{\s*--round:\s*"Lingxi CJK Quotes", "Baloo 2 Variable"/);
    expect(css).toMatch(/--round: "Baloo 2 Variable"/);
    expect(css).toMatch(/--label: var\(--round\)/);
  });
});
