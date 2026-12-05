// @vitest-environment happy-dom
/**
 * F5 (journey 32 with Rabby, 2026-12-05): when a founder egg purchase succeeded, the egg screen's fourth choice ("Hatch
 * from founder egg #n") was inserted above the sale card, so the card jumped 271 px down and its "the egg is yours" note
 * and transaction link fell behind the Hatch button. The choice now comes after the card: the card stays where it was.
 * F15 (found while picturing F5): the choice, and its confirm screen, were the screen's own state, so when the full game
 * took over from a first visit's screen the egg fell back to an ordinary one and an open confirm screen vanished.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { MotionGlobalConfig } from "motion/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../game/network", async (orig) => ({
  ...(await orig<typeof import("../game/network")>()),
  deployment: { founderEggs: "0x0000000000000000000000000000000000000001" },
}));
// the sale card itself is FounderEggCard.test.tsx's: here only where it stands matters
vi.mock("./founders/FounderEggCard", () => ({
  FounderEggCard: () => createElement("section", { className: "founder-card" }, "sale card"),
}));

afterEach(() => vi.restoreAllMocks());

describe("the egg screen once a wallet holds a founder egg (F5)", () => {
  it("draws the fourth choice after the sale card, so a purchase never moves the card", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    MotionGlobalConfig.skipAnimations = true;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      putImageData: () => {},
      clearRect: () => {},
      drawImage: () => {},
    } as never);
    const { Hatch } = await import("./Hatch");
    const { useFounderMarks } = await import("../game/founderMarks");
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(Hatch, { onHatch: () => {} })));
    await vi.waitFor(() => expect(host.querySelector(".founder-card")).not.toBeNull());
    const card = host.querySelector(".founder-card")!;
    const before = Array.from(host.querySelectorAll("main > *")).indexOf(card);
    // the purchase lands: X Layer says the wallet now holds egg #3
    await act(async () => useFounderMarks.setState({ walletEgg: 3 }));
    const choice = host.querySelector(".founder-choice");
    expect(choice?.textContent).toContain("#3");
    // nothing new above the card, and the choice follows it
    expect(Array.from(host.querySelectorAll("main > *")).indexOf(card)).toBe(before);
    expect(card.compareDocumentPosition(choice!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    act(() => root.unmount());
    host.remove();
    MotionGlobalConfig.skipAnimations = false;
  });

  it("keeps the first minute to pick, name, hatch: the sale card comes after the name row and the Hatch button (polish 5)", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    MotionGlobalConfig.skipAnimations = true;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      putImageData: () => {},
      clearRect: () => {},
      drawImage: () => {},
    } as never);
    const { Hatch } = await import("./Hatch");
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(Hatch, { onHatch: () => {} })));
    await vi.waitFor(() => expect(host.querySelector(".founder-card")).not.toBeNull());
    const card = host.querySelector(".founder-card")!;
    const after = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(after(host.querySelector(".eggs")!, host.querySelector(".name-row")!)).toBe(true);
    expect(after(host.querySelector(".name-row")!, card)).toBe(true);
    expect(after(host.querySelector(".hatch-go")!, card)).toBe(true);
    act(() => root.unmount());
    host.remove();
    MotionGlobalConfig.skipAnimations = false;
  });

  it("keeps the founder egg chosen when the full game takes over from the first visit's screen (F15)", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    MotionGlobalConfig.skipAnimations = true;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      putImageData: () => {},
      clearRect: () => {},
      drawImage: () => {},
    } as never);
    const { Hatch } = await import("./Hatch");
    const { useFounderMarks } = await import("../game/founderMarks");
    const { useHatchDraft } = await import("./hatchDraft");
    useFounderMarks.setState({ walletEgg: 3 });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(Hatch, { onHatch: () => {} })));
    await act(async () => host.querySelector<HTMLButtonElement>(".founder-choice")!.click());
    expect(host.querySelector(".founder-choice")?.getAttribute("aria-checked")).toBe("true");
    // the hand-over: the first visit's screen goes and the full game draws the same screen again
    await act(async () => root.render(createElement("div")));
    await act(async () => root.render(createElement(Hatch, { onHatch: () => {} })));
    expect(host.querySelector(".founder-choice")?.getAttribute("aria-checked")).toBe("true");
    expect(host.querySelector(".hatch-go")?.textContent).toContain("#3");
    act(() => root.unmount());
    host.remove();
    useHatchDraft.getState().reset();
    MotionGlobalConfig.skipAnimations = false;
  });
});
