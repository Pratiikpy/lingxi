// @vitest-environment happy-dom
/**
 * F14 (journey 32 pictures, 2026-12-05): the Pet sheet's item shop and extras were blank boxes between their dashed
 * rules when scrolled to. A panel in a long sheet is drawn once it comes within 600 px of the screen, but the watch was
 * set on the sheet, whose scrolling body clips what it holds: the margin never reached past the body's edge, so a panel
 * started loading only once it was already on screen. The watch is now on the box that scrolls.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

const watched: Array<{ root: Element | Document | null | undefined; margin: string | undefined }> = [];
class WatchingObserver {
  constructor(_cb: IntersectionObserverCallback, o?: IntersectionObserverInit) {
    watched.push({ root: o?.root, margin: o?.rootMargin });
  }
  observe() {}
  disconnect() {}
}

afterEach(() => {
  watched.length = 0;
  document.body.innerHTML = "";
});

describe("a panel deep in a sheet (F14)", () => {
  it("is watched from the sheet's scrolling body, so it loads before it scrolls into view", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = WatchingObserver;
    const { Lazy } = await import("./Lazy");
    const sheet = document.createElement("div");
    sheet.className = "sheet";
    const body = document.createElement("div");
    body.className = "sbody";
    sheet.append(body);
    document.body.append(sheet);
    const root = createRoot(body);
    await act(async () => root.render(createElement(Lazy, null, createElement("p", null, "item shop"))));
    expect(watched).toHaveLength(1);
    expect(watched[0]!.root).toBe(body);
    expect(watched[0]!.margin).toBe("600px 0px");
    act(() => root.unmount());
  });
});
