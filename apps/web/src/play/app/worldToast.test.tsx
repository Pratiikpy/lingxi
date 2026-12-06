// @vitest-environment happy-dom
/**
 * HB3-5 (frame test, Half B batch 3): a harvest in the Bag sheet said its message in the room, under the open sheet and
 * its dim layer, so on a phone it was never seen and the plot just turned empty. Said while a sheet is open, the
 * world's message is drawn above the sheet; with no sheet open it stays in the room, above the thinking strip.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { useOpenSheets } from "../Sheets";
import { WorldToast } from "./RoomPanels";
import { useWorldMessage } from "./worldMessage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  useOpenSheets.setState({ count: 0 });
  useWorldMessage.getState().clear();
  document.body.innerHTML = "";
});

async function shown() {
  const room = document.createElement("div");
  room.className = "stage";
  document.body.append(room);
  const root = createRoot(room);
  await act(async () => root.render(createElement(WorldToast)));
  await act(async () => useWorldMessage.getState().show({ id: 1, text: "You picked 2 clover.", ms: 3000 }));
  // its entrance finishes first: an animation cut short by the unmount is reported by the test page as an error
  await act(async () => new Promise((r) => setTimeout(r, 400)));
  return { room, root };
}

describe("the world's message while a sheet is open (HB3-5)", () => {
  it("is drawn above the open sheet, not in the room beneath it", async () => {
    useOpenSheets.setState({ count: 1 });
    const { room, root } = await shown();
    const toast = document.querySelector(".world-toast");
    expect(toast?.textContent).toBe("You picked 2 clover.");
    expect(room.contains(toast), "not inside the room, under the sheet").toBe(false);
    expect(toast?.classList.contains("over-sheet")).toBe(true);
    act(() => root.unmount());
  });

  it("stays in the room when no sheet is open", async () => {
    const { room, root } = await shown();
    const toast = room.querySelector(".world-toast");
    expect(toast?.textContent).toBe("You picked 2 clover.");
    expect(toast?.classList.contains("over-sheet")).toBe(false);
    act(() => root.unmount());
  });
});
