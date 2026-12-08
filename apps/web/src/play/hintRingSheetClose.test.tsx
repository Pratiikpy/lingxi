// @vitest-environment happy-dom
/**
 * HB9-3: the onboarding hint ring points only into the layer on top. A sheet closed over the room slid out for 0.42 s
 * still on the page and still counted as that layer, and the ring looked again only every half second: the control the
 * quest is about stayed unringed for up to a second after the sheet was closed. The ring now lets a closing sheet go
 * with the press (the closing mark of HB9-2) and looks again as the sheets change.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leave, visit } from "../game/testGame";

afterEach(() => leave());

/** a few frames: far less than the sheet's 0.42 s slide and the ring's half-second look */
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

describe("the hint ring as a sheet closes (HB9-3)", () => {
  it("rings the quest's control again with the press, while the sheet is still sliding out", async () => {
    await visit({ at: Date.UTC(2026, 11, 8, 9) });
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const { useGame } = await import("../game/store");
    const { useWorld } = await import("../game/world");
    const { Sheet } = await import("./Sheets");
    const { HintRing } = await import("./Quests");
    useGame.getState().hatch("gentle", "Kiri");
    // the first onboarding quest taken: "pat your pet", whose hint points at the pet
    const w = useWorld.getState().world;
    useWorld.setState({
      world: {
        ...w,
        quests: { done: {}, ...(w.quests ?? {}), active: { q01: { at: 0, snap: { "CARE:pet": 0 } } } },
      } as never,
    });
    // the pet in the room, laid out (happy-dom lays nothing out, so it is placed by hand)
    const target = document.createElement("button");
    target.dataset.hint = "pet";
    Object.defineProperty(target, "offsetParent", { get: () => document.body });
    document.body.append(target);
    const page = (open: boolean) =>
      createElement(
        "div",
        null,
        createElement(HintRing),
        createElement(Sheet, { open, title: "Bag", onClose: () => {}, children: "the bag" }),
      );
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(page(false)));
    await frame();
    expect(host.querySelector(".hint-ring"), "the pet is ringed").not.toBeNull();

    await act(async () => root.render(page(true)));
    await settle();
    expect(host.querySelector(".hint-ring"), "not through an open sheet").toBeNull();

    await act(async () => root.render(page(false)));
    await frame();
    expect(host.querySelector(".sheet"), "the sheet is still sliding out").not.toBeNull();
    expect(host.querySelector(".hint-ring"), "the pet is ringed again already").not.toBeNull();

    // the slide ends before the page goes
    await settle();
    expect(host.querySelector(".sheet"), "and then the sheet is gone").toBeNull();
    act(() => root.unmount());
    host.remove();
    target.remove();
  });
});
