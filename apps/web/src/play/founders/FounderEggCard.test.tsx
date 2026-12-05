// @vitest-environment happy-dom
/**
 * F1 and F2 (found by the founder end-to-end spec on a fork, 2026-12-05): the number of eggs chosen on the founder card
 * was the card's own state, so when the egg screen was drawn again (the full game taking over from the first visit's
 * screen) the choice fell back to one, and a player who chose two paid for one. And the choice offered every wallet the
 * full per-wallet cap, so a wallet that had already bought one egg was offered two and then refused. The choice now lives
 * outside the card, and the eggs offered are the cap less what the wallet has bought. F3 (journey 32 with Rabby): a
 * wallet that had bought its two was still offered "Buy 1 egg"; it is now told it has its two instead.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../game/founders", async () => {
  const { create } = await import("zustand");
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
    buyEggs: vi.fn(async () => ({ tx: "0x01", eggs: [1], wallet: "0xa", holder: null })),
    founderProblem: () => null,
  };
});

afterEach(() => vi.restoreAllMocks());

async function mount() {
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
  return { host, root, FounderEggCard };
}

describe("the founder card's choice of how many eggs", () => {
  it("keeps the number chosen when the card is drawn again (F1)", async () => {
    const { host, root, FounderEggCard } = await mount();
    const two = Array.from(host.querySelectorAll<HTMLButtonElement>(".founder-qty button")).find(
      (b) => b.textContent === "2",
    );
    expect(two).toBeDefined();
    await act(async () => two!.click());
    // the egg screen drawn again, as when the full game takes over from the first visit's screen
    await act(async () => root.render(createElement("div")));
    await act(async () => root.render(createElement(FounderEggCard, { where: "hatch" })));
    const on = host.querySelector(".founder-qty button.on");
    expect(on?.textContent).toBe("2");
    expect(host.querySelector(".founder-buy .btn.primary")?.textContent).toContain("0.2");
    root.unmount();
  });

  it("offers a wallet only the eggs it may still buy (F2)", async () => {
    const { useFounders } = await import("../../game/founders");
    useFounders.setState({ wallet: "0xabc", bought: { "0xabc": 1 } } as never);
    const { host, root } = await mount();
    // one egg left for this wallet: no choice of two, and the button buys one
    expect(host.querySelector(".founder-qty")).toBeNull();
    expect(host.querySelector(".founder-buy .btn.primary")?.textContent).toContain("0.1");
    root.unmount();
  });

  it("offers a wallet that has bought its cap no further egg, and says why (F3)", async () => {
    const { useFounders } = await import("../../game/founders");
    useFounders.setState({ wallet: "0xabc", bought: { "0xabc": 2 } } as never);
    const { host, root } = await mount();
    expect(host.querySelector(".founder-buy")).toBeNull();
    expect(host.querySelector(".founder-full")?.textContent).toContain("as many as one wallet may buy");
    root.unmount();
  });

  it("offers no egg while a wallet known from an earlier visit is still being read (F4)", async () => {
    const { useFounders } = await import("../../game/founders");
    useFounders.setState({ wallet: "0xdef", bought: {}, unread: {} } as never);
    const { host, root } = await mount();
    expect(host.querySelector(".founder-buy")).toBeNull();
    expect(host.querySelector(".founder-reading")).not.toBeNull();
    // the reading lands: it has bought its two, so it is told so and still offered nothing
    await act(async () => useFounders.setState({ bought: { "0xdef": 2 } } as never));
    expect(host.querySelector(".founder-buy")).toBeNull();
    expect(host.querySelector(".founder-full")).not.toBeNull();
    root.unmount();
  });
});
