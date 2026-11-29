// @vitest-environment happy-dom
/**
 * R58: a first visit's handover to the full game keeps the keyboard's place. The hatch screen is drawn on its own first
 * and drawn again by the full game once it has loaded (FirstVisit.tsx); the swap replaced every control, so the focus
 * fell to the page and a key pressed then did nothing (CI's keyboard spec, 7888ba4: Space on an instinct switch lost).
 * The place is now kept across the swap, and no swap is made while a key is held down.
 */
import { act, createElement, startTransition } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MotionGlobalConfig } from "motion/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leave, visit } from "../game/testGame";

const handedOver: unknown[] = [];
vi.mock("./gameParts", async (actual) => ({
  ...(await actual<typeof import("./gameParts")>()),
  loadGame: () => Promise.resolve({ parts: "the game" }),
}));

afterEach(() => {
  vi.restoreAllMocks();
  handedOver.length = 0;
  document.body.innerHTML = "";
  leave();
});

async function setUp() {
  await visit({ at: Date.UTC(2026, 10, 28, 9) });
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  MotionGlobalConfig.skipAnimations = true;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    putImageData: () => {},
    clearRect: () => {},
    drawImage: () => {},
  } as never);
  const { Hatch } = await import("./Hatch");
  const { keepFocus } = await import("./handoverFocus");
  const mount = async (): Promise<{ host: HTMLElement; root: Root }> => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(Hatch, { onHatch: () => {} })));
    return { host, root };
  };
  return { Hatch, keepFocus, mount };
}

describe("the keyboard's place across the handover (R58)", () => {
  it("the focus is back on the same switch in the same task the new screen is drawn in, before any key can land (R77)", async () => {
    const { Hatch, keepFocus, mount } = await setUp();
    const first = await mount();
    first.host.querySelectorAll<HTMLButtonElement>(".instinct")[0]!.focus();
    keepFocus(first.host.querySelector(".hatch"));
    await act(async () => first.root.unmount());
    first.host.remove();
    // the full game draws its screen in a transition (main.tsx): the focus is read the moment the screen enters the
    // page, before React's next task, where effects that wait for the paint run; a key pressed then must find the switch
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const atDraw = new Promise<Element | null>((done) => {
      const watch = new MutationObserver(() => {
        if (!host.querySelector(".instinct")) return;
        watch.disconnect();
        done(document.activeElement);
      });
      watch.observe(host, { childList: true, subtree: true });
    });
    startTransition(() => root.render(createElement(Hatch, { onHatch: () => {} })));
    await vi.advanceTimersByTimeAsync(200);
    expect(await atDraw, "the switch has the focus as the screen is drawn").toBe(host.querySelectorAll(".instinct")[0]);
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    await act(async () => root.unmount());
  });

  it("the switch that had the focus has it again on the screen the full game draws", async () => {
    const { keepFocus, mount } = await setUp();
    const first = await mount();
    const greedy = first.host.querySelectorAll<HTMLButtonElement>(".instinct")[1]!;
    greedy.focus();
    expect(document.activeElement).toBe(greedy);
    keepFocus(first.host.querySelector(".hatch"));
    await act(async () => first.root.unmount());
    first.host.remove();
    const second = await mount();
    const again = second.host.querySelectorAll<HTMLButtonElement>(".instinct")[1]!;
    expect(document.activeElement, "the same switch, on the new screen").toBe(again);
    // and Space there works, as a player would press it
    await act(async () => again.click());
    expect(again.getAttribute("aria-checked")).toBe("true");
  });

  it("the name box gets the focus back with the caret where it was", async () => {
    const { keepFocus, mount } = await setUp();
    const first = await mount();
    const box = first.host.querySelector<HTMLInputElement>("#pet-name")!;
    box.focus();
    box.setSelectionRange(2, 2);
    keepFocus(first.host.querySelector(".hatch"));
    await act(async () => first.root.unmount());
    first.host.remove();
    const second = await mount();
    const again = second.host.querySelector<HTMLInputElement>("#pet-name")!;
    expect(document.activeElement).toBe(again);
    expect([again.selectionStart, again.selectionEnd]).toEqual([2, 2]);
  });

  it("a screen drawn with no place kept takes no focus", async () => {
    const { mount } = await setUp();
    await mount();
    expect(document.activeElement).toBe(document.body);
  });
});

describe("the handover waits while a key is held (R58)", () => {
  it("hands over only once the key is up, and keeps the place it hands over from", async () => {
    await setUp();
    const { FirstVisit } = await import("./FirstVisit");
    const { focusKept } = await import("./handoverFocus");
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(createElement(FirstVisit, { handOver: (g: unknown) => void handedOver.push(g), onFail: () => {} })),
    );
    host.querySelectorAll<HTMLButtonElement>(".instinct")[0]!.focus();
    // a key goes down (it also starts the game loading), and stays down a while
    // the page's clock is the test's (testGame fakes the timers): a second passes by the clock
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: " " }));
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(handedOver, "no swap while the key is held").toHaveLength(0);
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keyup", { key: " " }));
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(handedOver).toEqual([{ parts: "the game" }]);
    expect(focusKept(), "the switch's place is kept for the full game's screen").toBe(true);
    await act(async () => root.unmount());
  });
});

describe("a press the handover splits still lands, once (R99)", () => {
  // CI's keyboard spec again (52bd4a7): Space on an instinct switch did nothing. A button acts on Space when the key comes
  // up, on the element that got it down; the swap can land between the two, whenever React commits it, so the down went
  // to the old screen's switch and the up to the new one's, and neither acted. The same for a finger or a mouse.
  const space = (type: "keydown" | "keyup", el: Element) =>
    el.dispatchEvent(new KeyboardEvent(type, { key: " ", code: "Space", bubbles: true }));
  const pointer = (type: "pointerdown" | "pointerup", el: Element) =>
    el.dispatchEvent(new PointerEvent(type, { button: 0, bubbles: true }));

  async function split(press: (old: Element) => void, release: (now: Element) => void, which: number) {
    const { mount } = await setUp();
    const { watchHandover } = await import("./handoverFocus");
    const stop = watchHandover();
    try {
      const first = await mount();
      const old = first.host.querySelectorAll<HTMLButtonElement>(".instinct")[which]!;
      old.focus();
      press(old);
      await act(async () => first.root.unmount());
      first.host.remove();
      const second = await mount();
      const now = second.host.querySelectorAll<HTMLButtonElement>(".instinct")[which]!;
      release(now);
      return now;
    } finally {
      stop();
    }
  }

  it("Space down on the old screen's switch and up on the new one's turns it on, once", async () => {
    const now = await split(
      (old) => space("keydown", old),
      (n) => space("keyup", n),
      0,
    );
    expect(document.activeElement, "the focus came back to it").toBe(now);
    expect(now.getAttribute("aria-checked")).toBe("true");
  });

  it("a finger down on the old screen's switch and up on the new one's turns it on, once", async () => {
    const now = await split(
      (old) => pointer("pointerdown", old),
      (n) => pointer("pointerup", n),
      2,
    );
    expect(now.getAttribute("aria-checked")).toBe("true");
  });

  it("a press the swap did not split is left to the browser: no second click is added", async () => {
    const { mount } = await setUp();
    const { watchHandover } = await import("./handoverFocus");
    const stop = watchHandover();
    try {
      const screen = await mount();
      const sw = screen.host.querySelectorAll<HTMLButtonElement>(".instinct")[1]!;
      sw.focus();
      space("keydown", sw);
      space("keyup", sw);
      pointer("pointerdown", sw);
      pointer("pointerup", sw);
      // the test's browser adds no click of its own for Space, so any change here would be one this module added
      expect(sw.getAttribute("aria-checked")).toBe("false");
    } finally {
      stop();
    }
  });

  it("the focus goes back to where the player last was, however late the swap lands", async () => {
    const { mount } = await setUp();
    const { watchHandover } = await import("./handoverFocus");
    const stop = watchHandover();
    try {
      const first = await mount();
      const switches = first.host.querySelectorAll<HTMLButtonElement>(".instinct");
      switches[0]!.focus();
      // the player moves on after the hand-over began: the place kept is the latest one, not where the swap started
      switches[2]!.focus();
      await act(async () => first.root.unmount());
      first.host.remove();
      const second = await mount();
      expect(document.activeElement).toBe(second.host.querySelectorAll(".instinct")[2]);
    } finally {
      stop();
    }
  });
});

describe("a touch is the browser's to finish, and the watching ends with the handover (R103)", () => {
  // the review of R85 to R102: on a phone the browser clicks the control under the finger when a tap ends, wherever it
  // began, so the watcher's own click made a split tap act twice (3 of 3 slowed first visits flipped a switch back)
  const touch = (type: "pointerdown" | "pointerup", el: Element) =>
    el.dispatchEvent(new PointerEvent(type, { button: 0, pointerType: "touch", bubbles: true }));
  const space = (type: "keydown" | "keyup", el: Element) =>
    el.dispatchEvent(new KeyboardEvent(type, { key: " ", code: "Space", bubbles: true }));

  /** The screen drawn, then the watching started on the page it is in (setUp makes the page anew). */
  async function swapped(which: number) {
    const { mount } = await setUp();
    const { watchHandover } = await import("./handoverFocus");
    const stop = watchHandover();
    const first = await mount();
    const old = first.host.querySelectorAll<HTMLButtonElement>(".instinct")[which]!;
    return {
      old,
      stop,
      swap: async () => {
        await act(async () => first.root.unmount());
        first.host.remove();
        const second = await mount();
        return second.host.querySelectorAll<HTMLButtonElement>(".instinct")[which]!;
      },
    };
  }

  it("a tap the swap splits gets no click from the watcher: the browser's own lands once", async () => {
    const { old, swap, stop } = await swapped(0);
    try {
      touch("pointerdown", old);
      const now = await swap();
      // React applies what a click changed before the switch is read
      await act(async () => void touch("pointerup", now));
      expect(now.getAttribute("aria-checked"), "the watcher added nothing").toBe("false");
    } finally {
      stop();
    }
  });

  it("a browser click right after the watcher's own, on the same control, is let go", async () => {
    const { old, swap, stop } = await swapped(1);
    try {
      old.focus();
      space("keydown", old);
      const now = await swap();
      await act(async () => void space("keyup", now));
      expect(now.getAttribute("aria-checked")).toBe("true");
      // a second click arriving at once, as a browser's own would: the switch stays on
      await act(async () => now.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
      expect(now.getAttribute("aria-checked"), "one press, one change").toBe("true");
    } finally {
      stop();
    }
  });

  it("once the watching stops it keeps no place: a hatch screen drawn later takes no focus", async () => {
    const { mount } = await setUp();
    const { watchHandover } = await import("./handoverFocus");
    const stop = watchHandover();
    const first = await mount();
    first.host.querySelectorAll<HTMLButtonElement>(".instinct")[2]!.focus();
    stop();
    await act(async () => first.root.unmount());
    first.host.remove();
    await mount();
    expect(document.activeElement).toBe(document.body);
  });
});
