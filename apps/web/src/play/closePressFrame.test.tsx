// @vitest-environment happy-dom
/**
 * HB9-5: a sheet's Close is answered by its own frame alone. HB9-2 and HB9-3 had the notice lane and the hint ring
 * measure the page again in that frame (a requestAnimationFrame callback, run before its paint), and on CI the tab
 * sheets' Close presses went from 80-96 ms to 96-136 ms, past plan 47's 100. They now look once that frame is painted:
 * nothing of theirs has run when the press's frame callbacks are done, and both are in place a moment after.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leave, visit } from "../game/testGame";

afterEach(() => leave());

/** The scrim's fade and the sheet's slide run to their end (laneSheetClose.test.tsx says why and how). */
const settle = () =>
  act(async () => {
    for (const el of Array.from(document.querySelectorAll(".scrim"))) for (const a of el.getAnimations()) a.finish();
    await vi.advanceTimersByTimeAsync(1_000);
    for (let i = 0; i < 3; i++) await new Promise((next) => requestAnimationFrame(next));
  });

describe("a sheet's Close press and its frame (HB9-5)", () => {
  it("leaves the lane and the hint ring alone in the press's frame, and has both in place just after", async () => {
    await visit({ at: Date.UTC(2026, 11, 8, 9) });
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const { useGame } = await import("../game/store");
    const { useWorld } = await import("../game/world");
    const { Sheet } = await import("./Sheets");
    const { NoticeLane } = await import("./NoticeLane");
    const { HintRing } = await import("./Quests");
    useGame.getState().hatch("gentle", "Kiri");
    // the first onboarding quest taken: its hint rings the pet
    const w = useWorld.getState().world;
    useWorld.setState({
      world: {
        ...w,
        quests: { done: {}, ...(w.quests ?? {}), active: { q01: { at: 0, snap: { "CARE:pet": 0 } } } },
      } as never,
    });
    const stage = document.createElement("div");
    stage.className = "stage";
    const pet = document.createElement("button");
    pet.dataset.hint = "pet";
    Object.defineProperty(pet, "offsetParent", { get: () => document.body });
    stage.append(pet);
    document.body.append(stage);
    const page = (open: boolean) =>
      createElement(
        "div",
        null,
        createElement(NoticeLane, null, createElement("div", { className: "quest-toast" }, "Three pats: 10 coins")),
        createElement(HintRing),
        createElement(Sheet, { open, title: "Bag", onClose: () => {}, children: "the bag" }),
      );
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(page(true)));
    await settle();
    const lane = host.querySelector<HTMLElement>(".notice-lane")!;
    expect(lane.dataset.place, "over the open sheet").not.toBe("room");
    expect(host.querySelector(".hint-ring"), "the pet is not ringed through the sheet").toBeNull();

    // Close, and the frame that answers it: its callbacks run, the lane's and the ring's not among them
    await act(async () => root.render(page(false)));
    await act(async () => void (await new Promise((next) => requestAnimationFrame(next))));
    expect(lane.dataset.place, "the lane is not measured in the press's frame").not.toBe("room");
    expect(host.querySelector(".hint-ring"), "nor the ring").toBeNull();

    // the frame painted, both follow at once, the sheet still sliding out
    await act(async () => {
      await vi.advanceTimersByTimeAsync(16);
    });
    expect(host.querySelector(".sheet"), "the sheet is still sliding out").not.toBeNull();
    expect(lane.dataset.place, "the lane is back in the room").toBe("room");
    expect(host.querySelector(".hint-ring"), "the pet is ringed again").not.toBeNull();

    await settle();
    act(() => root.unmount());
    host.remove();
    stage.remove();
  });
});
