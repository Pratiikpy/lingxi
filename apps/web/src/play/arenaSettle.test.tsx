// @vitest-environment happy-dom
/**
 * CR5: an arena fight counts the moment it is decided. Reloading or leaving while it is played out used to undo it (the
 * run was saved only when the replay ended), so a lost fight could be fought again.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leave, visit } from "../game/testGame";

vi.mock("./Sprite", () => ({ Sprite: () => null }));
vi.mock("../game/arenaApi", () => ({ findRival: async () => null, saveLine: () => undefined }));
afterEach(() => leave());

describe("an arena fight is saved as soon as it is decided (CR5)", () => {
  it("the run has moved on while the fight is still being played out", async () => {
    await visit({ at: Date.UTC(2026, 10, 21, 9) });
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const { MotionGlobalConfig } = await import("motion/react");
    MotionGlobalConfig.skipAnimations = true;
    const { useGame } = await import("../game/store");
    const { useLang } = await import("../i18n");
    const { useRun } = await import("../game/arenarun");
    const { RunView } = await import("./ArenaRun");
    useLang.setState({ lang: "en" });
    useGame.getState().hatch("gentle", "Kiri");
    useRun.getState().begin();
    const before = useRun.getState().run!;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(RunView, { pet: useGame.getState().pet!, onClose: () => {} })));
    const fightButton = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) =>
      /^Fight|^Battle|^Spar/.test(b.textContent ?? ""),
    );
    expect(fightButton, "a fight button").toBeTruthy();
    await act(async () => fightButton!.click());
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    const after = useRun.getState().run!;
    expect(
      after.trophies !== before.trophies || after.hearts !== before.hearts || after.round !== before.round,
      "the fight's result is already in the saved run",
    ).toBe(true);
    expect(JSON.parse(localStorage.getItem("lingxi.run.v1")!).run.round).toBe(after.round);
    act(() => root.unmount());
    host.remove();
  });
});
