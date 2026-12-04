// @vitest-environment happy-dom
/**
 * N2: Catch the Treats runs one 20-second round. The screen redrawing mid-round hands the game a new onEnd each time;
 * that must never restart its clock (a newcomer saw 13s jump back to 20s), and the round ends exactly once.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leave, visit } from "../game/testGame";

vi.mock("./Sprite", () => ({ Sprite: () => null }));
afterEach(() => {
  leave();
  vi.useRealTimers();
});

describe("the catch game's clock (N2)", () => {
  it("keeps counting down through redraws with a new onEnd, and ends once at 20 seconds", async () => {
    await visit({ at: Date.UTC(2026, 10, 21, 9) });
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    // visit's fake clock does not fake frames: install one that does (a second install is ignored, so reset first)
    vi.useRealTimers();
    vi.useFakeTimers({
      now: Date.UTC(2026, 10, 21, 9),
      toFake: ["Date", "performance", "setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame"],
    });
    const { useGame } = await import("../game/store");
    const { CatchGame } = await import("./Games");
    useGame.getState().hatch("gentle", "Kiri");
    const pet = useGame.getState().pet!;
    const ends: number[] = [];
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const draw = () => root.render(createElement(CatchGame, { pet, onEnd: (s: number) => ends.push(s) }));
    await act(async () => draw());
    const left = () => host.querySelector(".game-hud span:last-child")!.textContent;
    await act(async () => vi.advanceTimersByTime(7_100));
    expect(left()).toBe("13s");
    // a redraw mid-round, as the pet's meters ticking would cause
    await act(async () => draw());
    await act(async () => vi.advanceTimersByTime(1_000));
    expect(left(), "the clock did not restart").toBe("12s");
    await act(async () => vi.advanceTimersByTime(13_000));
    expect(ends, "the round ended once").toHaveLength(1);
    expect(host.querySelector(".game-how")?.textContent).toMatch(/finger or mouse/);
    act(() => root.unmount());
    host.remove();
  });
});
