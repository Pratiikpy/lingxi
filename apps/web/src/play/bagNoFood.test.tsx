// @vitest-environment happy-dom
/**
 * HB8-7: with the food run out, the Bag said only "Nothing here yet. Look around on your walks", though the Corner Shop
 * and the Vending Machine sell food for coins. It names both, with the price each starts at, and opens the map.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { MotionGlobalConfig } from "motion/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ITEM, ROOMS } from "@lingxi/world";
import { leave, visit } from "../game/testGame";
import { canvasStandIn } from "./canvasStandIn";

afterEach(() => leave());

const cheapest = (room: number) =>
  Math.min(
    ...ROOMS[room]!.shop.map((i) => ITEM[i]!)
      .filter((it) => it.kind === "food")
      .map((it) => it.price!),
  );

describe("the Bag with no food (HB8-7)", () => {
  it("names where food is sold, from what price, in both languages, and opens the map", async () => {
    await visit({ at: Date.UTC(2026, 10, 27, 9) });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => canvasStandIn()) as never);
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    MotionGlobalConfig.skipAnimations = true;
    const { useGame } = await import("../game/store");
    const { useWorld } = await import("../game/world");
    const { useLang } = await import("../i18n");
    const { BagPanel } = await import("./WorldPanels");
    useGame.getState().hatch("gentle", "Kiko");
    const w = useWorld.getState().world;
    const bag = Object.fromEntries(Object.entries(w.bag).filter(([k]) => ITEM[Number(k)]?.kind !== "food"));
    useWorld.setState({ world: { ...w, bag, room: 1 } });
    const shop = cheapest(13);
    const machine = cheapest(4);
    for (const lang of ["en", "zh"] as const) {
      useLang.setState({ lang });
      let mapped = 0;
      const host = document.createElement("div");
      document.body.append(host);
      const root = createRoot(host);
      await act(async () => root.render(createElement(BagPanel, { onFed: () => {}, onMap: () => mapped++ })));
      const where = host.querySelector(".bag-where")!.textContent!;
      if (lang === "en")
        expect(where).toBe(
          `Food is sold at the Corner Shop (from ${shop} coins) and the Vending Machine (from ${machine} coins). Walk there on the map to buy some.`,
        );
      else
        expect(where).toBe(
          `吃的可以买：街角小店（${shop} 金币起）、自动贩卖机（${machine} 金币起）。在地图上走过去就能买。`,
        );
      await act(async () => host.querySelector<HTMLButtonElement>(".bag-map")!.click());
      expect(mapped).toBe(1);
      act(() => root.unmount());
      host.remove();
    }
    MotionGlobalConfig.skipAnimations = false;
  });
});
