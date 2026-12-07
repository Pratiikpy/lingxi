// @vitest-environment happy-dom
/**
 * HB4-4 (B1 batch 4, journey 32 at a phone size in a desktop browser, Chinese, slowed): a sheet locks the page behind it
 * (R69, `html:has(.sheet) { overflow: hidden }`), and where the page is taller than the window a desktop browser takes
 * its scrollbar away while the sheet is up and gives it back when it closes: the whole home moved 16 px sideways each
 * time (layout shift 0.098 on closing, 0.106 on opening) and the room's chips folded into icons and out again. The page
 * keeps the scrollbar's room while it scrolls, so a sheet opening or closing moves nothing behind it.
 *
 * CI-3 (CI on e41f337c, e2e/specs/room-visitors.spec.ts at 390 by 932): the room was first kept on every page, scrolling
 * or not, so a page that does not scroll lost a scrollbar's width to a scrollbar it never had. The home's room drew a size
 * smaller (a scale of 3 rather than 4) and showed pixels 7 to 120 rather than its middle, unlike the same width with no
 * scrollbar. The room is kept only while the page scrolls.
 */
import { readFileSync } from "node:fs";
import { URL as NodeURL, fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SCROLLS, keepScrollbarRoom, scrollsBy } from "./scrollbarRoom";

const css = readFileSync(fileURLToPath(new NodeURL("./play.css", import.meta.url)), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

/** The declarations of every rule whose selector list names exactly `selector`. */
const rulesFor = (selector: string) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1]!.split(",").some((s) => s.trim() === selector))
    .map((m) => m[2]!);

/** A ResizeObserver whose reports the test makes, as a browser makes them after a layout. */
class Observed {
  static last: Observed | null = null;
  watched: Element[] = [];
  constructor(readonly report: () => void) {
    Observed.last = this;
  }
  observe(el: Element) {
    this.watched.push(el);
  }
  disconnect() {
    this.watched = [];
  }
}

/** Makes the page this tall in a window this tall, as layout would. */
function sized(scrollHeight: number, clientHeight: number) {
  const root = document.documentElement;
  Object.defineProperty(root, "scrollHeight", { configurable: true, value: scrollHeight });
  Object.defineProperty(root, "clientHeight", { configurable: true, value: clientHeight });
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.classList.remove(SCROLLS);
});

describe("a sheet opening or closing moves nothing behind it (HB4-4)", () => {
  it("keeps the scrollbar's room on the page, so locking it under a sheet changes no width", () => {
    expect(rulesFor("html:has(.sheet)").join(";"), "the page is still locked under a sheet (R69)").toMatch(
      /overflow:\s*hidden/,
    );
    expect(rulesFor("html.scrolls").join(";")).toMatch(/scrollbar-gutter:\s*stable/);
  });

  it("marks the page as scrolling once it is taller than its window, and only then", () => {
    vi.stubGlobal("ResizeObserver", Observed);
    sized(2000, 844);
    const stop = keepScrollbarRoom();
    expect(Observed.last!.watched).toContain(document.documentElement);
    Observed.last!.report();
    expect(document.documentElement.classList.contains(SCROLLS)).toBe(true);
    sized(844, 844);
    Observed.last!.report();
    expect(document.documentElement.classList.contains(SCROLLS)).toBe(false);
    stop();
  });
});

describe("a page that does not scroll keeps all its width (CI-3)", () => {
  it("keeps no scrollbar room on every page whatever its height", () => {
    // a gutter on every page took a scrollbar's width from a page with no scrollbar to lose
    for (const rule of rulesFor("html")) expect(rule).not.toMatch(/scrollbar-gutter/);
    expect(scrollsBy({ scrollHeight: 844, clientHeight: 844 })).toBe(false);
    expect(scrollsBy({ scrollHeight: 845, clientHeight: 844 })).toBe(true);
  });

  it("leaves a short page unmarked from its first report", () => {
    vi.stubGlobal("ResizeObserver", Observed);
    sized(700, 932);
    const stop = keepScrollbarRoom();
    Observed.last!.report();
    expect(document.documentElement.classList.contains(SCROLLS)).toBe(false);
    stop();
  });
});
