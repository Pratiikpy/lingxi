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
    await frame();
    const lane = host.querySelector<HTMLElement>(".notice-lane")!;
    expect(lane.dataset.place, "over the open sheet").not.toBe("room");

    await act(async () => root.render(page(false)));
    await frame();
    expect(host.querySelector(".sheet"), "the sheet is still sliding out").not.toBeNull();
    expect(lane.dataset.place, "the lane has already gone back to the room").toBe("room");

    act(() => root.unmount());
    host.remove();
    stage.remove();
  });
});
