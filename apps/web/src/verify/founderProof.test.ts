/**
 * Plan 47 A3, done check 3 on the proof page: a pet's on-chain picture is checked for its colours as well as its
 * pixels, against the palette the game draws it in (its line's dawn colours for a founder).
 */
import { describe, expect, it } from "vitest";
import { CORAL, FOUNDER_OF, ROLES, type Palette } from "@lingxi/art";
import { coloursSame, styleColours, writtenAs } from "./founderProof";

/** A picture's style block written as PetLook writes it. */
function svgIn(p: Palette): string {
  const style = ROLES.slice(1)
    .map((r, i) => {
      const c = p[r as keyof Palette];
      const hex = c.slice(1, 7).toUpperCase();
      const a = c.length === 9 ? parseInt(c.slice(7), 16) : 255;
      const pct = Math.floor((a * 100 + 127) / 255);
      return `.c${i + 1}{fill:#${hex}${a === 255 ? "" : `;fill-opacity:.${String(pct).padStart(2, "0")}`}}`;
    })
    .join("");
  return `<svg><style>${style}</style><rect x="1" y="1" width="1" height="1" class="c5"/></svg>`;
}

const used = new Set(["O", "o", "D", "d", "m", "l", "h", "e", "s"]);

describe("the proof page's colour check", () => {
  it("reads a style block role by role", () => {
    const got = styleColours(svgIn(CORAL));
    expect(got).toEqual(writtenAs(CORAL));
  });
  it("an ordinary pet in its everyday colours matches, and not as a founder", () => {
    expect(coloursSame(svgIn(CORAL), "gentle", 0, 2, used)).toBe(true);
    expect(coloursSame(svgIn(CORAL), "gentle", 4, 2, used)).toBe(false);
  });
  it("a founder in its dawn colours matches, and not as an ordinary pet", () => {
    for (const line of ["gentle", "bold", "curious"] as const) {
      expect(coloursSame(svgIn(FOUNDER_OF[line]), line, 9, 3, used)).toBe(true);
      expect(coloursSame(svgIn(FOUNDER_OF[line]), line, 0, 3, used)).toBe(false);
    }
  });
  it("leaves an egg and a picture with no styles unchecked", () => {
    expect(coloursSame(svgIn(CORAL), "gentle", 0, 0, used)).toBeUndefined();
    expect(coloursSame("<svg></svg>", "gentle", 0, 1, used)).toBeUndefined();
  });
});
