// @vitest-environment happy-dom
/**
 * HB8-18, the keepsake's side: a keepsake sent and not confirmed yet was told as "That didn't go through. Nothing
 * changed", the same failure the founder card showed for eggs that were bought (the fork, 2 of 7 setups). It is now said
 * to be on its way, the row offers no second Make while it is followed, and the keepsake is named and its page opens
 * once X Layer confirms it.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const followed: { resolve: (id: bigint | null) => void } = { resolve: () => {} };
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 160"><text>Bao</text></svg>';
let releasePage: (svg: string) => void = () => {};
/** the name X Layer holds for the pet, as the mocked read answers it */
const chainName: string | null = "Bao";

vi.mock("../../game/keepsakes", async () => {
  const { create } = await import("zustand");
  const useKeepsakes = create(() => ({
    days: {
      "7": [
        { day: 30, made: null, readyAt: 0, price: 5n * 10n ** 16n },
        { day: 100, made: null, readyAt: 4_000_000_000, price: 5n * 10n ** 16n },
        { day: 365, made: null, readyAt: 4_000_000_000, price: 5n * 10n ** 16n },
      ],
    } as Record<string, unknown[]>,
    reading: {} as Record<string, string>,
    held: [],
    pages: {} as Record<string, string>,
  }));
  return {
    useKeepsakes,
    readDays: async () => null,
    chainNameOf: vi.fn(async () => chainName),
    makeOne: vi.fn(async () => {
      const { StillPending } = await import("@lingxi/chain");
      throw new StillPending("keepsake", "0xd9a7");
    }),
    followKeepsake: vi.fn(() => new Promise<bigint | null>((resolve) => (followed.resolve = resolve))),
    pageOf: vi.fn(
      () =>
        new Promise<string>((ok) => {
          releasePage = (svg) => {
            useKeepsakes.setState((s) => ({ pages: { ...s.pages, "9": svg } }));
            ok(svg);
          };
        }),
    ),
  };
});
vi.mock("../../game/chain", async () => {
  const { create } = await import("zustand");
  return { useChain: create(() => ({ record: { petId: "7", lastDay: 31, owner: "0xa", device: false } })) };
});
vi.mock("../../game/world", async () => {
  const { create } = await import("zustand");
  return { useWorld: create(() => ({ world: { flags: [] } })) };
});
vi.mock("../../game/sound", () => ({ play: () => {} }));
vi.mock("../../game/network", () => ({ explorerTx: () => null }));
vi.mock("../../game/gameClock", () => ({ now: () => 2_000_000_000_000 }));

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

const pet = { name: "Bao", line: 0, bornAt: 1_700_000_000_000 } as never;

describe("a keepsake sent and not confirmed yet (HB8-18)", () => {
  it("is said to be on its way, offers no second Make, and is named once X Layer confirms it", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const { KeepsakeChainRow } = await import("./KeepsakeChain");
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(KeepsakeChainRow, { pet })));
    const make = () => document.querySelector<HTMLButtonElement>(".ks-day.is-ready .btn.primary")!;
    await act(async () => make().click());
    await act(async () => document.querySelector<HTMLButtonElement>(".fam-modal .btn.primary")!.click());
    const note = () => document.querySelector(".ks-row .ks-note")?.textContent ?? "";
    expect(note()).toContain("isn't confirmed yet");
    expect(note()).not.toMatch(/Nothing changed|didn't go through/);
    expect(make().disabled, "no second Make while the first is followed").toBe(true);
    await act(async () => followed.resolve(9n));
    await act(async () => releasePage(SVG));
    expect(note()).toContain("Keepsake #9 is made");
    expect(make().disabled).toBe(false);
    await act(async () => root.unmount());
  });
});
