// @vitest-environment happy-dom
/**
 * HB6-6 (journey 38 on the fork, Rabby, desktop): pressing Adopt with too little BEM, or turning the purchase down in the
 * wallet, wrote the game's answer under the centre's grid, below the card and out of sight in the sheet: the press
 * seemed to do nothing. Each answer is now brought into view.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CheckedOffer } from "../game/adoption";

const offer = {
  offer: {
    petId: 6n,
    live: true,
    price: 100_000_000n,
    coParent: null,
    seller: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
    pet: { line: 0, born: Math.floor(Date.now() / 1000) },
  },
  papers: null,
  problem: null,
} as unknown as CheckedOffer;

vi.mock("./Sprite", () => ({ Sprite: () => null }));
vi.mock("../game/sound", () => ({ play: () => undefined }));
vi.mock("../game/chain", () => ({ recordOf: () => undefined }));
vi.mock("../game/adoption", () => ({
  adoptionAvailable: () => true,
  papersAvailable: () => true,
  centreTerms: async () => ({
    feeBps: 300,
    coParentBps: 1000,
    youngAge: 3 * 86_400,
    minPrice: 1n,
    maxPrice: 10n ** 12n,
  }),
  browseOffers: async () => [offer],
  neverMoved: async () => false,
  adoptFromCentre: async () => {
    throw new Error("notEnoughBem");
  },
  offerForAdoption: async () => ({ ok: false, reason: "notYours" }),
  withdrawFromCentre: async () => undefined,
  atCentre: () => false,
  checkCentre: async () => undefined,
  takeFarewells: () => [],
}));

afterEach(() => vi.restoreAllMocks());

describe("the adoption centre's answer is seen where it was asked (HB6-6)", () => {
  it("brings the answer to an Adopt press into view", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const { useLang } = await import("../i18n");
    const { AdoptionPanel } = await import("./Adoption");
    useLang.setState({ lang: "en" });
    const seen: string[] = [];
    vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(function (this: HTMLElement) {
      seen.push(this.textContent ?? "");
    });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const pet = { name: "Kiri", line: "gentle", bornAt: Date.now() } as never;
    await act(async () => root.render(createElement(AdoptionPanel, { pet })));
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    const adopt = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent === "Adopt");
    expect(adopt, "an Adopt button on the card").toBeTruthy();
    await act(async () => adopt!.click());
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    const said = host.querySelector("[role=status]")?.textContent ?? "";
    expect(said).toMatch(/doesn't hold enough BEM/);
    expect(seen).toContain(said);
    act(() => root.unmount());
    host.remove();
    // the panel's module graph (the chain and art packages) takes a while to load on a busy machine
  }, 120_000);
});
