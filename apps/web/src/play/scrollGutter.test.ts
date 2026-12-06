/**
 * HB4-4 (B1 batch 4, journey 32 at a phone size in a desktop browser, Chinese, slowed): a sheet locks the page behind it
 * (R69, `html:has(.sheet) { overflow: hidden }`), and where the page is taller than the window a desktop browser takes
 * its scrollbar away while the sheet is up and gives it back when it closes: the whole home moved 16 px sideways each
 * time (layout shift 0.098 on closing, 0.106 on opening) and the room's chips folded into icons and out again. The page
 * keeps the scrollbar's room whether or not it is scrolled, so a sheet opening or closing moves nothing behind it.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./play.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The declarations of every rule whose selector list names exactly `selector`. */
const rulesFor = (selector: string) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1]!.split(",").some((s) => s.trim() === selector))
    .map((m) => m[2]!);

describe("a sheet opening or closing moves nothing behind it (HB4-4)", () => {
  it("keeps the scrollbar's room on the page, so locking it under a sheet changes no width", () => {
    expect(rulesFor("html:has(.sheet)").join(";"), "the page is still locked under a sheet (R69)").toMatch(
      /overflow:\s*hidden/,
    );
    expect(rulesFor("html").join(";")).toMatch(/scrollbar-gutter:\s*stable/);
  });
});
