// @vitest-environment happy-dom
/**
 * HB8-18, the founder's mark: a crown sent and not confirmed yet was told as "That didn't go through. Nothing changed;
 * try again in a moment", and the button to give the mark came back, the same failure the founder card showed for eggs
 * that were bought (the fork, 2 of 7 setups). It is now said to be on its way, the button stays off while it is
 * followed, and the pet's number is said once X Layer confirms it.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const followed: { resolve: (n: number | null) => void } = { resolve: () => {} };

vi.mock("../../game/founders", async () => {
  const { create } = await import("zustand");
  const { founderProblem } = await import("../../game/founderProblem");
  const actual = await vi.importActual<typeof import("../../game/founders")>("../../game/founders");
  return {
    useFounders: create(() => ({ sale: null, wallet: "0xa", eggs: { "0xa": [5] }, bought: {}, unread: {} })),
    eggToUse: actual.eggToUse,
    knownWallets: () => [],
    readSale: async () => null,
    readEggs: async () => null,
    checkWallet: async () => ({ wallet: "0xa", eggs: [5] }),
    crown: vi.fn(async () => {
      const { StillPending } = await import("@lingxi/chain");
      throw new StillPending("crown", "0xd9a7");
    }),
    followCrown: vi.fn(() => new Promise<number | null>((resolve) => (followed.resolve = resolve))),
    founderProblem,
  };
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

const pet = { name: "Dawn", line: "gentle", bornAt: Date.UTC(2026, 11, 5) } as never;
const record = { petId: "4", owner: "0xa", device: false, founder: 0 } as never;

describe("the founder's mark sent and not confirmed yet (HB8-18)", () => {
  it("is said to be on its way, offers no second press, and says the number once X Layer confirms it", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      putImageData: () => {},
      clearRect: () => {},
      fillRect: () => {},
      drawImage: () => {},
    } as never);
    const { FounderMark } = await import("./FounderUse");
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(FounderMark, { pet, record })));
    const give = () => host.querySelector<HTMLButtonElement>(".founder-row > .btn.primary")!;
    expect(give().textContent).toContain("founder's mark");
    await act(async () => give().click());
    await act(async () => document.querySelector<HTMLButtonElement>(".founder-confirm .btn.primary")!.click());
    const said = () => host.querySelector(".founder-row")?.textContent ?? "";
    expect(said()).toContain("isn't confirmed yet");
    expect(said()).not.toMatch(/Nothing changed|didn't go through/);
    expect(give().disabled, "no second press while the first is followed").toBe(true);
    await act(async () => followed.resolve(5));
    expect(said()).toContain("Dawn is founder #5 now");
    expect(give().disabled).toBe(false);
    await act(async () => root.unmount());
  });
});
