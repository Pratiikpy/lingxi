// @vitest-environment happy-dom
/**
 * A name typed while the full game takes over from a first visit's screen. The game is drawn in a transition, and what
 * was typed between its last render and the moment it entered the page was missing from the new name box until React's
 * effects ran: the next letter landed on the suggested name and replaced what the player had typed. And the new box did
 * not follow the draft until then either, so each letter typed into it was put back to the suggested name.
 */
import { type ReactNode, createElement, startTransition, useInsertionEffect } from "react";
import { createRoot } from "react-dom/client";
import { MotionGlobalConfig } from "motion/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leave, visit } from "../game/testGame";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
  leave();
});

async function setUp() {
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
  return { Hatch, useHatchDraft, watchHandover };
}

/** Draws `parts` in a transition, as main.tsx does, and runs `look` on the name box in the task it is drawn in. */
async function drawn<T>(parts: ReactNode[], look: (box: HTMLInputElement) => T): Promise<T> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const seen = new Promise<T>((done) => {
    const watch = new MutationObserver(() => {
      const box = host.querySelector<HTMLInputElement>("#pet-name");
      if (!box) return;
      watch.disconnect();
      done(look(box));
    });
    watch.observe(host, { childList: true, subtree: true });
  });
  startTransition(() => root.render(parts));
  await vi.advanceTimersByTimeAsync(200);
  const out = await seen;
  root.unmount();
  await vi.advanceTimersByTimeAsync(200);
  return out;
}

/** A letter reaching the box as the browser delivers it: the box's own value first, then the event. */
function type(box: HTMLInputElement, value: string): void {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, value);
  box.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("a name typed as the full game takes over", () => {
  it("is in the new name box the moment it is drawn, with the caret where it was", async () => {
    const { Hatch, useHatchDraft, watchHandover } = await setUp();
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
    const parts = [createElement(TypedMeanwhile, { key: "t" }), createElement(Hatch, { key: "h", onHatch: () => {} })];
    const at = await drawn(parts, (box) => [box.value, box.selectionStart, document.activeElement === box]);
    expect(at).toEqual(["Quq", 2, true]);
    stop();
    useHatchDraft.getState().reset();
  });

  it("keeps every letter typed into the new name box from the moment it is drawn", async () => {
    const { Hatch, useHatchDraft } = await setUp();
    const kept = await drawn([createElement(Hatch, { key: "h", onHatch: () => {} })], (box) =>
      ["Q", "u", "q", "u"].map((letter, i) => {
        type(box, i === 0 ? letter : box.value + letter);
        return box.value;
      }),
    );
    expect(kept).toEqual(["Q", "Qu", "Quq", "Ququ"]);
    expect(useHatchDraft.getState().typed).toBe("Ququ");
    useHatchDraft.getState().reset();
  });
});
