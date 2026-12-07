// @vitest-environment happy-dom
/**
 * Plan 47 B4 ("the egg form comes back"), measured again on a production build on 2026-12-05: a first visit's hatch
 * cleared the egg screen's draft the moment it handed the pet to the full game, but the full game is drawn in a
 * transition, so the first visit's screen redrew its egg choices for about 0.1 s before the room took over. The draft is
 * now cleared by the room once it is on screen; until then the screen keeps the hatched pet on its last frame.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { MotionGlobalConfig } from "motion/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// the room's code is in hand and its warm-up done at once: the hatch hands the pet over as the crack ends (CI-1b's wait
// for the room is hatchWarm.test.tsx's)
vi.mock("../scene/sceneLoader", () => ({
  loadRoomScene: async () => ({ warmRoom: async () => {} }),
  loadedRoomScene: () => null,
}));

const hatched: string[] = [];
// the full game, in: its handover is left pending, as a transition still being drawn
vi.mock("./gameParts", () => ({
  loadGame: async () => ({
    useGame: { getState: () => ({ hatch: (_l: string, name: string) => void hatched.push(name) }) },
  }),
}));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("a first visit's hatch handing over to the full game (B4)", () => {
  it("keeps the hatched pet on screen, never the egg choices, until the room takes over", async () => {
    vi.useFakeTimers();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    MotionGlobalConfig.skipAnimations = true;
    const proto = Element.prototype as { animate?: unknown };
    const animate = proto.animate;
    delete proto.animate;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      putImageData: () => {},
      clearRect: () => {},
      drawImage: () => {},
    } as never);
    const { FirstVisit } = await import("./FirstVisit");
    const { useHatchDraft } = await import("./hatchDraft");
    const handOver = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(FirstVisit, { handOver, onFail: () => {} })));
    await act(async () => useHatchDraft.getState().update({ typed: "Ember" }));
    await act(async () => host.querySelector<HTMLButtonElement>(".hatch-go")!.click());
    // the crack runs its frames, the pet is handed to the full game, which is still being drawn
    await act(async () => void (await vi.advanceTimersByTimeAsync(420 * 5 + 50)));
    expect(hatched).toEqual(["Ember"]);
    expect(handOver).toHaveBeenCalled();
    expect(host.querySelector(".eggs"), "the egg choices are not drawn again").toBeNull();
    expect(host.querySelector(".hatch-stage"), "the hatched pet stays on screen").not.toBeNull();
    act(() => root.unmount());
    host.remove();
    useHatchDraft.getState().reset();
    proto.animate = animate;
    MotionGlobalConfig.skipAnimations = false;
  });
});
