/**
 * R75: the landing hero's light words drawn over the scene (the name, the links, "See how it thinks") read on bright
 * foliage at every size and hour: each carries a plum outline a pixel wide on every side, not a drop alone, which left
 * them white on pale leaves at dusk.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "landing.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const declarations = (selector: string) =>
  [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].find((m) => m[1]!.trim() === selector)?.[2] ?? "";

describe("the hero's light words read over the art (R75)", () => {
  it("the outline is a pixel on every side, in the brand's plum", () => {
    const outline = /--over-art:([^;]+);/.exec(declarations(".l-hero"))?.[1] ?? "";
    for (const [x, y] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ])
      expect(outline.replace(/\s+/g, " "), `${x},${y}`).toContain(
        `${x === 0 ? 0 : `${x}px`} ${y === 0 ? 0 : `${y}px`} 0 #2b2140`,
      );
  });

  it("the name and the links carry it", () => {
    for (const selector of [".l-brand", ".l-links a"])
      expect(declarations(selector), selector).toMatch(/text-shadow:\s*var\(--over-art\)/);
  });

  it("the outline is two pixels wide, and the title carries one too (Prateek, 2026-11-29)", () => {
    const outline = /--over-art:([^;]+);/.exec(declarations(".l-hero"))?.[1]?.replace(/\s+/g, " ") ?? "";
    for (const ring of ["-2px 0 0 #2b2140", "2px 0 0 #2b2140", "0 -2px 0 #2b2140", "0 2px 0 #2b2140"])
      expect(outline, ring).toContain(ring);
    const title = declarations(".l-copy h1").replace(/\s+/g, " ");
    for (const ring of ["-2px 0 0 #2b2140", "2px 0 0 #2b2140", "0 -2px 0 #2b2140", "0 2px 0 #2b2140"])
      expect(title, ring).toContain(ring);
  });

  it("See how it thinks is a light button of its own, not words on the leaves", () => {
    const quiet = declarations(".l-quiet");
    expect(quiet).toMatch(/background:\s*rgba\(255, 247, 232, 0\.9\d\)/);
    expect(quiet).toMatch(/color:\s*#2b2140/);
    expect(quiet).not.toMatch(/text-shadow/);
  });

  it("a shade lies between the scene and the words, and takes no tap", () => {
    const both = declarations(".l-hero::before,\n.l-hero::after");
    expect(both).toMatch(/z-index:\s*1/);
    expect(both).toMatch(/pointer-events:\s*none/);
    expect(declarations(".l-hero::before").replace(/\s+/g, " ")).toMatch(
      /linear-gradient\( ?to bottom, rgba\(27, 22, 48/,
    );
    expect(declarations(".l-hero::after")).toMatch(/radial-gradient\(/);
  });
});
