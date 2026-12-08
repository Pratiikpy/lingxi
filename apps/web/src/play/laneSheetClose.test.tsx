// @vitest-environment happy-dom
/**
 * HB9-2: a sheet closed with a quest's toast showing above it slid out for 0.42 s still on the page, and only when the
 * slide ended did the notice lane leave its place over the sheet for the room's top: the toast on screen jumped up and
 * sideways half a second after the press, with nothing pressed (the transitions suite, T06's hand-in). The lane now
 * leaves a closing sheet at once, with the press that closed it.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leave, visit } from "../game/testGame";

afterEach(() => leave());

/** a few frames: far less than the sheet's 0.42 s slide */
const frame = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(50);
  });

/**
 * The sheet's slide and its scrim's fade run to their end, as a player sees them: one cut short (an opening sheet
 * closed at once, or the page unmounted mid-slide) is cancelled, and happy-dom reports that as an error. The scrim fades
 * on happy-dom's own clock and is finished here; the sheet slides on the game's clock, moved past the slide, drawn on
 * the page's frames, which are real ones.
 */
const settle = () =>
  act(async () => {
    for (const el of Array.from(document.querySelectorAll(".scrim"))) for (const a of el.getAnimations()) a.finish();
    await vi.advanceTimersByTimeAsync(1_000);
    for (let i = 0; i < 3; i++) await new Promise((next) => requestAnimationFrame(next));
  });

describe("the notice lane as a sheet closes (HB9-2)", () => {
  it("goes back to the room with the press, while the sheet is still sliding out", async () => {
    await visit({ at: Date.UTC(2026, 11, 8, 9) });
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const { Sheet } = await import("./Sheets");
    const { NoticeLane } = await import("./NoticeLane");
    // the room the lane measures when no sheet is open
    const stage = document.createElement("div");
    stage.className = "stage";
    document.body.append(stage);
    const page = (open: boolean) =>
      createElement(
        "div",
        null,
        createElement(NoticeLane, null, createElement("div", { className: "quest-toast" }, "Three pats: 10 coins")),
        createElement(Sheet, { open, title: "Quests", onClose: () => {}, children: "the book" }),
      );
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(page(true)));
    await settle();
    const lane = host.querySelector<HTMLElement>(".notice-lane")!;
    expect(lane.dataset.place, "over the open sheet").not.toBe("room");

    await act(async () => root.render(page(false)));
    await frame();
    expect(host.querySelector(".sheet"), "the sheet is still sliding out").not.toBeNull();
    expect(lane.dataset.place, "the lane has already gone back to the room").toBe("room");

    // the slide ends before the page goes
    await settle();
    expect(host.querySelector(".sheet"), "and then the sheet is gone").toBeNull();
    act(() => root.unmount());
    host.remove();
    stage.remove();
  });
});
