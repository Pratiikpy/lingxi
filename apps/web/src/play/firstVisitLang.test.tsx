// @vitest-environment happy-dom
/**
 * P47-10: a first visit in Chinese. A new player whose browser is set to Chinese gets the first visit's own hatch screen
 * in Chinese (FirstVisit.tsx), and the page under it must say so too: its language (which a screen reader reads it in,
 * and which picks the Chinese fonts), its title (the browser tab) and its description. The full game set them once it
 * took over, but the first visit's screen never did, so the page stayed lang="en" with the English title until the
 * player's first touch or a few quiet seconds later (journey 32 in phone, dark, Chinese).
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { MotionGlobalConfig } from "motion/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leave, visit } from "../game/testGame";

vi.mock("./gameParts", async (actual) => ({
  ...(await actual<typeof import("./gameParts")>()),
  // the rest of the game never arrives here: the first visit's screen is the one on show
  loadGame: () => new Promise(() => {}),
}));

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
  document.documentElement.lang = "en";
  document.title = "";
  leave();
});

describe("a first visit in the reader's language (P47-10)", () => {
  it("names the page Chinese, with its Chinese title, while the first visit's hatch screen is on show", async () => {
    await visit({ at: Date.UTC(2026, 11, 5, 9) });
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    MotionGlobalConfig.skipAnimations = true;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      putImageData: () => {},
      clearRect: () => {},
      drawImage: () => {},
    } as never);
    // the page as play.html serves it: English until the game says otherwise
    document.documentElement.lang = "en";
    document.title = "Lingxi";
    const { useLang } = await import("../i18n");
    const { PAGE_META } = await import("../i18n/pageMeta");
    useLang.setState({ lang: "zh" });
    const { FirstVisit } = await import("./FirstVisit");
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(FirstVisit, { handOver: () => {}, onFail: () => {} })));
    expect(host.querySelector(".hatch"), "the first visit's hatch screen is on show").not.toBeNull();
    expect(document.documentElement.lang).toBe("zh-CN");
    expect(document.title).toBe(PAGE_META.play.title.zh);
    await act(async () => root.unmount());
  });
});
