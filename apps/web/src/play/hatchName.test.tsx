// @vitest-environment happy-dom
/**
 * TG2: the name an egg comes with stays as the player switches its instincts on and off. It was read from the whole
 * circuit, instincts and all, so switching an instinct on (Tinkerer, the curious one) renamed the pet: the button had said "Hatch Numibo" and a pet
 * called Sukes hatched. The name hatched is the one on the button.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { MotionGlobalConfig } from "motion/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leave, visit } from "../game/testGame";

// the room's code is in hand and its warm-up done at once: the hatch hands the pet over as the crack ends (CI-1b's wait
// for the room is hatchWarm.test.tsx's)
vi.mock("../scene/sceneLoader", () => ({
  loadRoomScene: async () => ({ warmRoom: async () => {} }),
  loadedRoomScene: () => null,
}));

afterEach(() => (vi.restoreAllMocks(), leave()));

describe("the egg's name (TG2)", () => {
  it("stays the same as instincts are switched, and is the name that hatches", async () => {
    await visit({ at: Date.UTC(2026, 10, 26, 9) });
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    MotionGlobalConfig.skipAnimations = true;
    // this page's own animations reject when one is cut short by the unmount: the game's motion runs in script instead
    const proto = Element.prototype as { animate?: unknown };
    const animate = proto.animate;
    delete proto.animate;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      putImageData: () => {},
      clearRect: () => {},
      drawImage: () => {},
    } as never);
    const { Hatch } = await import("./Hatch");
    const { useHatchDraft } = await import("./hatchDraft");
    const hatched: string[] = [];
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(Hatch, { onHatch: (_line, name) => void hatched.push(name) })));
    const label = () => host.querySelector<HTMLButtonElement>(".hatch-go")!.textContent;
    const before = label();
    for (const set of [["curious"], ["curious", "brave"], ["greedy", "calm"]] as const) {
      await act(async () => useHatchDraft.getState().update({ instincts: [...set] }));
      expect(label(), `with ${set.join(" and ")} on`).toBe(before);
    }
    useHatchDraft.getState().update({ cracking: -1 });
    await act(async () => host.querySelector<HTMLButtonElement>(".hatch-go")!.click());
    await act(async () => void (await vi.advanceTimersByTimeAsync(3_000)));
    expect(`Hatch ${hatched[0]}`).toBe(before);
    act(() => root.unmount());
    host.remove();
    proto.animate = animate;
  });
});
