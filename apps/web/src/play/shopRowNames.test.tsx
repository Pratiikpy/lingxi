// @vitest-environment happy-dom
/**
 * a11y R8 (HB8-11): each row of the item shop's shelf says what its buttons act on. Every row's button was called "Buy"
 * (and, once held, "Resell"), so a screen reader read the shelf as "Buy, button" four times over; the end-to-end check
 * caught it whenever the shelf had been read from X Layer before it looked (CI, shard 1 of 4).
 */
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leave, show, visit } from "../game/testGame";

afterEach(() => {
  leave();
  document.body.innerHTML = "";
});

async function row(lang: "en" | "zh", name: string) {
  await visit({ at: Date.UTC(2026, 11, 8, 9) });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    putImageData: () => {},
    clearRect: () => {},
    fillRect: () => {},
    drawImage: () => {},
  } as never);
  const { ShopCard } = await import("./ItemShop");
  return show(
    createElement(ShopCard, {
      piece: "lamp",
      icon: { rows: ["a"], colors: { a: "#000000" } },
      name,
      supply: 50,
      item: { price: 10n ** 8n, available: 12n } as never,
      have: true,
      buyWhenHeld: true,
      heldNote: "",
      resellDefault: 10n ** 8n,
      busy: null,
      lang,
      onBuy: () => {},
      resell: null,
      setResell: () => {},
      onList: () => {},
    }),
  );
}

const names = () =>
  Array.from(document.querySelectorAll<HTMLButtonElement>(".itemshop-card button")).map((b) => [
    b.textContent,
    b.getAttribute("aria-label"),
  ]);

describe("the item shop's rows (R8, HB8-11)", () => {
  it("name the piece on each row's Buy and Resell, in both languages", async () => {
    const en = await row("en", "Paper lamp");
    expect(names()).toEqual([
      ["Buy", "Buy Paper lamp"],
      ["Resell", "Resell Paper lamp"],
    ]);
    en.unmount();
    const zh = await row("zh", "纸灯");
    expect(names().map(([, label]) => label)).toEqual(["购买纸灯", "转卖纸灯"]);
    zh.unmount();
  });
});
