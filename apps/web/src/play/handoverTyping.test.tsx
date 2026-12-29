// @vitest-environment happy-dom
/**
 * A name typed while the full game takes over from a first visit's screen. The game is drawn in a transition, and what
 * was typed between its last render and the moment it entered the page was missing from the new name box until React's
 * effects ran: the next letter landed on the suggested name and replaced what the player had typed.
 */
import { createElement, startTransition, useInsertionEffect } from "react";
import { createRoot } from "react-dom/client";
import { MotionGlobalConfig } from "motion/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leave, visit } from "../game/testGame";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
  leave();
});

describe("a name typed as the full game takes over", () => {
  it("is in the new name box the moment it is drawn, with the caret where it was", async () => {
    await visit({ at: Date.UTC(2026, 10, 28, 9) });
    MotionGlobalConfig.skipAnimations = true;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      putImageData: () => {},
      clearRect: () => {},
      drawImage: () => {},
    } as never);
    const { Hatch } = await import("./Hatch");
    const { useHatchDraft } = await import("./hatchDraft");
    const { watchHandover } = await import("./handoverFocus");
    const stop = watchHandover();
    // the first visit's name box, with "Quq" typed and the caret after the "u"
    const old = document.createElement("main");
    old.className = "hatch";
    old.innerHTML = `<input id="pet-name" value="Ramu">`;
    document.body.append(old);
    const typedIn = old.querySelector("input")!;
    typedIn.focus();
    typedIn.value = "Quq";
    typedIn.setSelectionRange(2, 2);
    typedIn.dispatchEvent(new Event("input", { bubbles: true }));

    // the letters reach the draft once the new screen is rendered and before it is on the page
    const TypedMeanwhile = () => {
      useInsertionEffect(() => {
        old.remove();
        useHatchDraft.getState().update({ typed: "Quq" });
      }, []);
      return null;
    };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const atDraw = new Promise<[string, number | null, boolean]>((done) => {
      const watch = new MutationObserver(() => {
        const box = host.querySelector<HTMLInputElement>("#pet-name");
        if (!box) return;
        watch.disconnect();
        done([box.value, box.selectionStart, document.activeElement === box]);
      });
      watch.observe(host, { childList: true, subtree: true });
    });
    startTransition(() =>
      root.render([createElement(TypedMeanwhile, { key: "t" }), createElement(Hatch, { key: "h", onHatch: () => {} })]),
    );
    await vi.advanceTimersByTimeAsync(200);
    expect(await atDraw).toEqual(["Quq", 2, true]);
    stop();
    root.unmount();
    await vi.advanceTimersByTimeAsync(200);
    useHatchDraft.getState().reset();
  });
});
