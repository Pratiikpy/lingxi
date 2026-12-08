// @vitest-environment happy-dom
/**
 * HB8-18, the season pass's side: a pass bought and not confirmed yet was told as "That didn't go through. Nothing
 * changed", the same failure the founder card showed for eggs that were bought (the fork, 2 of 7 setups). It is now said
 * to be on its way, the card offers no second Buy while it is followed, and says whose pass it is once X Layer confirms
 * it.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const followed: { resolve: (ok: boolean) => void } = { resolve: () => {} };

vi.mock("../../game/passes", async () => {
  const { create } = await import("zustand");
  const edition = { id: 1, season: "blossom", price: 10n ** 15n, items: [] };
  const usePasses = create(() => ({
    editions: [edition],
    season: "blossom",
    state: "ok",
    wallet: "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266",
    held: {} as Record<string, string[]>,
  }));
  return {
    usePasses,
    editionNow: () => edition,
    nextOnSale: () => 2_000_000_000_000,
    seasonTurns: () => 1,
    readPasses: async () => null,
    readHeld: async () => null,
    checkPassWallet: async () => ({ wallet: "0xa", seasons: [] }),
    buySeasonPass: vi.fn(async () => {
      const { StillPending } = await import("@lingxi/chain");
      throw new StillPending("pass", "0xd9a7");
    }),
    followPassPurchase: vi.fn(() => new Promise<boolean>((resolve) => (followed.resolve = resolve))),
  };
});
vi.mock("../../game/passesHere", async () => {
  const { create } = await import("zustand");
  return {
    ...(await vi.importActual<object>("../../game/passesHere")),
    passesOn: () => true,
    passWallet: () => null,
    courtyardBgs: () => null,
    useYardUi: create(() => ({ seasonSheet: false, inYard: false })),
  };
});
vi.mock("../../game/sound", async (orig) => ({ ...(await orig<object>()), play: () => {} }));
vi.mock("../../game/network", async (orig) => ({
  ...(await orig<object>()),
  explorerTx: () => null,
  injected: () => ({}),
}));
vi.mock("../../game/telegram", async (orig) => ({ ...(await orig<object>()), inTelegram: () => false }));
vi.mock("../../game/move", async (orig) => ({ ...(await orig<object>()), walletNeeded: () => {} }));
vi.mock("../../game/gameClock", async (orig) => ({ ...(await orig<object>()), now: () => 2_000_000_000_000 }));
vi.mock("../../game/founderMarks", async (orig) => ({ ...(await orig<object>()), useOwnFounder: () => null }));

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("a season pass sent and not confirmed yet (HB8-18)", () => {
  it("is said to be on its way, offers no second Buy, and says whose it is once X Layer confirms it", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      putImageData: () => {},
      clearRect: () => {},
      fillRect: () => {},
      drawImage: () => {},
    } as never);
    const { PassCard } = await import("./PassCard");
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(PassCard, { pet: null, where: "shop" })));
    const buy = () => document.querySelector<HTMLButtonElement>(".pass-buy > .btn.primary")!;
    expect(buy()).not.toBeNull();
    await act(async () => buy().click());
    const note = () => document.querySelector(".pass-card [role=status], .pass-card [role=alert]")?.textContent ?? "";
    expect(note()).toContain("isn't confirmed yet");
    expect(note()).not.toMatch(/Nothing changed|didn't go through/);
    expect(buy().disabled, "no second Buy while the first is followed").toBe(true);
    await act(async () => followed.resolve(true));
    expect(note()).toContain("pass is yours for good");
    expect(buy().disabled).toBe(false);
    await act(async () => root.unmount());
  });
});
