// @vitest-environment happy-dom
/**
 * P47-2 (journey 33, a keepsake made with Rabby on a fork, recorded frame by frame): after the player paid 0.05 OKB the
 * keepsake's page opened as "Reading the page from X Layer" for 4.5 s, then the card jumped from 217 px to 516 px tall
 * as the page arrived. The page is now read while the confirm still says "Making…", so it opens drawn; and wherever a
 * page must still be read (seen again later), its place is kept at the page's own size, so nothing jumps.
 *
 * P47-3 (the same run): the page carries the name X Layer holds for the pet, and a pet whose name was never claimed
 * there got a paid page reading "Lingxi #4" though the confirm spoke of "Bao". The confirm now says so before paying.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 160"><text>Bao</text></svg>';
let releasePage: (svg: string) => void = () => {};
/** the name X Layer holds for the pet, as the mocked read answers it */
let chainName: string | null = "Bao";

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
    makeOne: vi.fn(async () => ({ tx: "0x01", id: 9n })),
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
vi.mock("../../game/paidProblem", () => ({ keepsakeProblem: () => "failed" }));

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

const pet = { name: "Bao", line: 0, bornAt: 1_700_000_000_000 } as never;

async function mount() {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const { KeepsakeChainRow, KeepsakePage } = await import("./KeepsakeChain");
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  return { host, root, KeepsakeChainRow, KeepsakePage };
}

describe("a keepsake's page (P47-2)", () => {
  it("opens drawn after a keepsake is made: its page is read before the confirm closes", async () => {
    const { root, KeepsakeChainRow } = await mount();
    await act(async () => root.render(createElement(KeepsakeChainRow, { pet })));
    const make = document.querySelector<HTMLButtonElement>(".ks-day.is-ready .btn.primary");
    expect(make).not.toBeNull();
    await act(async () => make!.click());
    const yes = document.querySelector<HTMLButtonElement>(".fam-modal .btn.primary");
    expect(yes?.textContent).toContain("0.05 OKB");
    await act(async () => yes!.click());
    // made, the page still being read: the confirm stays, saying so, and no half-empty page is shown
    expect(document.querySelector(".ks-page-card")).toBeNull();
    expect(document.querySelector(".fam-modal")?.textContent).toContain("Drawing its page");
    await act(async () => releasePage(SVG));
    const page = document.querySelector<HTMLImageElement>(".ks-page-card img.ks-page");
    expect(page).not.toBeNull();
    expect(document.querySelector(".ks-page-card")?.textContent).not.toContain("Reading the page");
    await act(async () => root.unmount());
  });

  it("keeps the page's own place while a page seen again is read, so the card does not jump", async () => {
    const { root, KeepsakePage } = await mount();
    await act(async () => root.render(createElement(KeepsakePage, { id: 11n, onClose: () => {} })));
    const wait = document.querySelector(".ks-page-card .ks-page");
    expect(wait, "a box the page's size stands where the page will be").not.toBeNull();
    expect(wait?.textContent).toContain("Reading the page from X Layer");
    await act(async () => root.unmount());
  });
});

describe("the keepsake confirm and the pet's name on X Layer (P47-3)", () => {
  const openConfirm = async () => {
    const { root, KeepsakeChainRow } = await mount();
    await act(async () => root.render(createElement(KeepsakeChainRow, { pet })));
    await act(async () => document.querySelector<HTMLButtonElement>(".ks-day.is-ready .btn.primary")!.click());
    return root;
  };

  it("says the page will read Lingxi #<id> when the pet's name is not on X Layer", async () => {
    chainName = "";
    const root = await openConfirm();
    const note = document.querySelector(".fam-modal .ks-unnamed");
    expect(note?.textContent).toContain("Lingxi #7");
    expect(note?.textContent).toContain("Name on chain");
    await act(async () => root.unmount());
  });

  it("says nothing more when the pet's name is on X Layer, or cannot be read", async () => {
    for (const n of ["Bao", null]) {
      chainName = n;
      const root = await openConfirm();
      expect(document.querySelector(".fam-modal")).not.toBeNull();
      expect(document.querySelector(".fam-modal .ks-unnamed")).toBeNull();
      await act(async () => root.unmount());
      document.body.innerHTML = "";
    }
  });
});
