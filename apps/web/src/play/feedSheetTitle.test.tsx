// @vitest-environment happy-dom
/**
 * N8: on a pet's first day the Bag tab is still locked, yet Feed opens the bag to pick a food. The sheet says what it
 * is doing ("Feed Kiri") rather than calling itself the Bag the tab bar says is not open yet; once the bag opens, it is
 * the Bag again.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leave, visit } from "../game/testGame";

vi.mock("./Sprite", () => ({ Sprite: () => null }));
afterEach(() => leave());

describe("the sheet Feed opens is named for feeding while the bag is locked (N8)", () => {
  it("says Feed Kiri while the bag is locked, and Bag once it is open", async () => {
    await visit({ at: Date.UTC(2026, 10, 21, 9) });
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const { MotionGlobalConfig } = await import("motion/react");
    MotionGlobalConfig.skipAnimations = true;
    const { useGame } = await import("../game/store");
    const { useLang } = await import("../i18n");
    const { TabSheets } = await import("./app/TabSheets");
    useLang.setState({ lang: "en" });
    useGame.getState().hatch("gentle", "Kiri");
    const pet = useGame.getState().pet!;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const draw = (bagLocked: boolean) =>
      root.render(createElement(TabSheets, { tab: "bag", close: () => {}, pick: () => {}, pet, bagLocked }));
    const title = () => document.querySelector("[role=dialog] h2, .sheet h2")?.textContent;
    await act(async () => draw(true));
    expect(title()).toBe("Feed Kiri");
    await act(async () => draw(false));
    expect(title()).toBe("Bag");
    act(() => root.unmount());
    host.remove();
  });
});
