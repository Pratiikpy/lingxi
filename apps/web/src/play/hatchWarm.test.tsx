// @vitest-environment happy-dom
/**
 * F7b: the room's Pixi app is started ahead of the hatch (F7), but at the player's first press or key on the egg screen,
 * never as the screen first draws. Started on arrival, it held play.html's first seconds: CI's Lighthouse run 47494341573
 * scored the page 67 against its floor of 85 (largest paint 6.6 s, 400 ms blocked).
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { MotionGlobalConfig } from "motion/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const warmRoom = vi.fn();
vi.mock("../scene/sceneLoader", () => ({
  loadRoomScene: async () => ({ warmRoom }),
  loadedRoomScene: () => null,
}));

afterEach(() => {
  vi.restoreAllMocks();
  warmRoom.mockClear();
});

async function egg() {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  MotionGlobalConfig.skipAnimations = true;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    putImageData: () => {},
    clearRect: () => {},
    drawImage: () => {},
  } as never);
  const { Hatch } = await import("./Hatch");
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(createElement(Hatch, { onHatch: () => {} })));
  // the scene's code and the world's pictures have arrived
  await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
  return {
    host,
    done: () => {
      act(() => root.unmount());
      host.remove();
      MotionGlobalConfig.skipAnimations = false;
    },
  };
}

describe("the room started ahead of the hatch (F7b)", () => {
  it("is not started while the egg screen first draws, only at the player's first press", async () => {
    const { host, done } = await egg();
    expect(warmRoom, "nothing started on arrival").not.toHaveBeenCalled();
    await act(async () => {
      host.querySelector("button")!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(warmRoom).toHaveBeenCalledTimes(1);
    done();
  });

  // HB5-9: the transitions suite timed the Hatch press at 72 to 144 ms (Event Timing) when it was the first press: the
  // room's start ran inside the press's own task, before its answer could be painted
  it("starts after the press has been answered, not in the press's own task (HB5-9)", async () => {
    const { host, done } = await egg();
    await act(async () => {
      host.querySelector("button")!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      for (let i = 0; i < 5; i++) await Promise.resolve();
    });
    expect(warmRoom, "not while the press is handled").not.toHaveBeenCalled();
    await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
    expect(warmRoom, "after the next frame").toHaveBeenCalledTimes(1);
    done();
  });

  it("is started by a first key too, for a player on the keyboard", async () => {
    const { done } = await egg();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(warmRoom).toHaveBeenCalledTimes(1);
    done();
  });
});
