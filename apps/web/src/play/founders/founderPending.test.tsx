// @vitest-environment happy-dom
/**
 * HB8-18 (the fork, 2 of 7 setups of plan 47's suites): two founder eggs were bought, and the card said "That didn't go
 * through. Nothing changed; try again in a moment." The purchase was mined, but the wait for it gave up, and every error
 * after a purchase was sent read as a failure. A purchase sent and not confirmed yet is now said so, with no second Buy
 * while it is followed, and the eggs it bought are named once X Layer confirms it.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StillPending } from "@lingxi/chain";

const followed: { resolve: (eggs: number[] | null) => void } = { resolve: () => {} };

vi.mock("../../game/founders", async () => {
  const { create } = await import("zustand");
  const { founderProblem } = await import("../../game/founderProblem");
  const useFounders = create(() => ({
    sale: {
      price: 10n ** 17n,
      supply: 419,
      reserve: 19,
      perWallet: 2,
      sold: 0,
      gifted: 0,
      used: 0,
      left: 400,
      opens: 0,
      holderEnds: 0,
      closes: 2_000_000_000,
      phase: "open",
    },
    saleState: "ok",
    wallet: null as string | null,
    eggs: {} as Record<string, number[]>,
    bought: {} as Record<string, number>,
    unread: {} as Record<string, true>,
  }));
  return {
    useFounders,
    foundersOn: () => true,
    readSale: async () => null,
    readEggs: async () => null,
    checkWallet: async () => ({ eggs: [] }),
    buyEggs: vi.fn(async () => {
      throw new StillPending("purchase", "0xd9a7");
    }),
    followPurchase: vi.fn(() => new Promise<number[] | null>((resolve) => (followed.resolve = resolve))),
    founderProblem,
  };
});

afterEach(() => vi.restoreAllMocks());

describe("a founder egg purchase sent and not confirmed yet (HB8-18)", () => {
  it("is said to be on its way, offers no second Buy, and names the eggs once X Layer confirms it", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      putImageData: () => {},
      clearRect: () => {},
      drawImage: () => {},
    } as never);
    const { FounderEggCard } = await import("./FounderEggCard");
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(FounderEggCard, { where: "hatch" })));
    const buy = () => host.querySelector<HTMLButtonElement>(".founder-buy .btn.primary")!;
    await act(async () => buy().click());
    const note = () => host.querySelector(".founder-note")?.textContent ?? "";
    expect(note()).toContain("isn't confirmed yet");
    expect(note()).toContain("Don't pay again");
    expect(note()).not.toMatch(/Nothing changed|didn't go through/);
    expect(buy().disabled, "no second Buy while the first is followed").toBe(true);
    await act(async () => followed.resolve([1, 2]));
    expect(note()).toContain("Founder eggs #1 and #2 are yours");
    expect(buy().disabled).toBe(false);
    root.unmount();
  });
});
