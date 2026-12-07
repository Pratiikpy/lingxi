// @vitest-environment happy-dom
/**
 * CI-2 (CI on e41f337c, e2e/specs/tap-body.spec.ts at a phone size): with a visitor's card open, the pet's quest call
 * ("Kiri wants to say something") lay over the card's close button and took its taps. Both stand at the same height in
 * the room (z-index 6) and the call is drawn after the cards, so wherever a short room brought the card's top row up to
 * the call's corner, the card could not be closed. The call steps aside while a card is open, as it does for the circuit.
 */
import { readFileSync } from "node:fs";
import { URL as NodeURL, fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new NodeURL("./play.css", import.meta.url)), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

/** Every selector of a rule that hides what it names. */
const hiders = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter((m) => /(^|;)\s*display:\s*none/.test(m[2]!))
  .flatMap((m) => m[1]!.split(",").map((s) => s.trim()));

/** The room as the game draws it: its cards, then the pet's call, side by side in the room's section. */
function room(withCard: boolean): HTMLButtonElement {
  document.body.innerHTML = `<section class="room">${
    withCard ? `<div class="visitor-card" role="dialog"><b>Lane42</b><button class="icon-x"></button></div>` : ""
  }<button class="pet-quest"></button></section>`;
  return document.querySelector<HTMLButtonElement>(".pet-quest")!;
}

const hidden = (el: Element) =>
  hiders.some((s) => {
    try {
      return el.matches(s);
    } catch {
      return false; // a selector this DOM cannot test (a pseudo-element) names no button
    }
  });

describe("an open visitor's card is never under the pet's quest call (CI-2)", () => {
  it("hides the call while a card is open", () => {
    expect(hidden(room(true)), "the call steps aside while the card is open").toBe(true);
  });

  it("shows the call again once the card has closed", () => {
    expect(hidden(room(false))).toBe(false);
  });
});
