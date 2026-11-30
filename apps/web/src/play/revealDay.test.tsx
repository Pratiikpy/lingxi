// @vitest-environment happy-dom
/**
 * P8: the growth chart named day 8 for the grown-up form whatever happened, but time spent with a need at zero does not
 * count toward growing up (G5), so a pet left hungry was still a teen on day 8 with nothing to say why. The chart names
 * the day it will really grow up and says why it moved.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPet, mindBrain } from "@lingxi/game";
import { leave, visit } from "../game/testGame";

const AT = Date.UTC(2026, 10, 22, 9);
afterEach(() => leave());

async function chart(stalledBeats: number): Promise<string> {
  await visit({ at: AT });
  // the test page has no canvas: the form sprites draw into a stand-in
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({
    clearRect: () => undefined,
    fillRect: () => undefined,
    putImageData: () => undefined,
    drawImage: () => undefined,
    createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    imageSmoothingEnabled: false,
    fillStyle: "",
  })) as never);
  const { EvolutionChart } = await import("./Sheets");
  const pet = {
    ...createPet({
      name: "Momo",
      line: "gentle",
      now: AT,
      tzOffsetMin: 0,
      brain: mindBrain({ line: "gentle", lessons: [] }),
    }),
    stalledBeats,
  };
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(createElement(EvolutionChart, { pet })));
  const text = host.querySelector(".evo > .small")?.textContent ?? "";
  act(() => root.unmount());
  host.remove();
  return text;
}

describe("the day the grown-up form is revealed (P8)", () => {
  it("is day 8 for a pet whose needs never hit zero", async () => {
    const text = await chart(0);
    expect(text).toContain("Revealed when it grows up, on day 8.");
    expect(text).not.toContain("need at zero");
  });

  it("moves back by every whole day spent with a need at zero, and says why", async () => {
    const text = await chart(30 * 60);
    expect(text).toContain("on day 9.");
    expect(text).toContain("It spent 30 hours with a need at zero");
  });
});
