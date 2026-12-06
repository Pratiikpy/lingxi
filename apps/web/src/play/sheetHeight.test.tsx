// @vitest-environment happy-dom
/**
 * HB3-2, HB3-3 (frame test, Half B batch 3): an open sheet changed height in one frame when what it holds changed. The
 * spar sheet snapped from half height to almost full when the fight's result appeared (the ring jumped 320 px, a layout
 * shift of 0.32 on a phone), and on a slowed phone a sheet whose panel arrived late jumped to full height. The sheet now
 * moves between the two heights in one animated move.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const watchers: Array<{ cb: ResizeObserverCallback; el: Element | null }> = [];
class FakeResizeObserver {
  private entry: { cb: ResizeObserverCallback; el: Element | null };
  constructor(cb: ResizeObserverCallback) {
    this.entry = { cb, el: null };
    watchers.push(this.entry);
  }
  observe(el: Element) {
    this.entry.el = el;
  }
  disconnect() {
    this.entry.el = null;
  }
}

let height = 300;
const moves: Array<Keyframe[]> = [];

beforeEach(() => {
  watchers.length = 0;
  moves.length = 0;
  height = 300;
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    return { height: this.classList.contains("sheet") ? height : 0 } as DOMRect;
  });
  (HTMLElement.prototype as { animate?: unknown }).animate = function (frames: Keyframe[]) {
    // the sheet's slide in (motion's own moves) is not what is checked here
    if (Array.isArray(frames) && frames.some((f) => "height" in f)) moves.push(frames);
    return { cancel() {}, onfinish: null, oncancel: null } as unknown as Animation;
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (HTMLElement.prototype as { animate?: unknown }).animate;
  document.body.innerHTML = "";
});

describe("an open sheet whose content changes size (HB3-2, HB3-3)", () => {
  it("grows from the height it had to the new one in one animated move, not a jump", async () => {
    const { Sheet } = await import("./Sheets");
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(
        createElement(Sheet, {
          open: true,
          title: "Spar",
          onClose: () => {},
          children: createElement("p", null, "ring"),
        }),
      ),
    );
    const sheet = host.querySelector(".sheet");
    const watch = watchers.find((w) => w.el === sheet);
    expect(watch, "the sheet's size is watched while it is open").toBeDefined();
    // the fight ends: the result appears under the ring and the sheet takes almost the whole screen
    height = 620;
    act(() => watch!.cb([], {} as ResizeObserver));
    expect(moves).toEqual([[{ height: "300px" }, { height: "620px" }]]);
    act(() => root.unmount());
  });
});
