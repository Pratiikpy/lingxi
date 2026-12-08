// @vitest-environment happy-dom
/**
 * HB9-6: the notice lane and the hint ring look at the page again only when a sheet or dialog opens, closes or begins
 * sliding out, never for the game's other changes (a clock, a meter, a line of words), which made two forced layouts
 * in every frame the game drew anything and kept presses waiting.
 */
import { afterEach, describe, expect, it } from "vitest";
import { layerChanged } from "./layerChanges";

/** The changes one step makes to the page, as a MutationObserver reports them. */
async function changesOf(step: () => void): Promise<MutationRecord[]> {
  const seen: MutationRecord[] = [];
  const watch = new MutationObserver((c) => seen.push(...c));
  watch.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributeFilter: ["data-closing"],
  });
  step();
  await new Promise((r) => setTimeout(r, 0));
  watch.disconnect();
  return seen;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("which changes to the page are a layer's (HB9-6)", () => {
  it("ignores the game's own changes: a clock's digits, a meter, a new line of words", async () => {
    document.body.innerHTML = `<main class="stage"><p class="clock">09:12</p><div class="meter"></div></main>`;
    const changes = await changesOf(() => {
      document.querySelector(".clock")!.textContent = "09:13";
      const word = document.createElement("p");
      word.className = "say";
      word.textContent = "Mm, a nap.";
      document.querySelector(".stage")!.append(word);
      document.querySelector(".meter")!.replaceChildren(document.createElement("span"));
    });
    expect(changes.length).toBeGreaterThan(0);
    expect(layerChanged(changes)).toBe(false);
  });

  it("sees a sheet opening, also when it comes inside a wrapper", async () => {
    const opened = await changesOf(() => {
      const wrap = document.createElement("div");
      wrap.innerHTML = `<section class="sheet"><header class="shead">Bag</header></section>`;
      document.body.append(wrap);
    });
    expect(layerChanged(opened)).toBe(true);
  });

  it("sees a sheet marked as closing, and a sheet or dialog taken away", async () => {
    document.body.innerHTML = `<section class="sheet"></section><div class="fam-modal"></div>`;
    const closing = await changesOf(() => document.querySelector(".sheet")!.setAttribute("data-closing", ""));
    expect(layerChanged(closing)).toBe(true);
    const gone = await changesOf(() => document.querySelector(".fam-modal")!.remove());
    expect(layerChanged(gone)).toBe(true);
  });
});
