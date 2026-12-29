// @vitest-environment happy-dom
/**
 * A dialog opened on a first visit's own screen, before the full game is in. The game does not take over while a
 * founder egg's confirm screen waits for an answer, so that screen looks after the keyboard itself: the dialog takes the
 * focus, and gives it back when it is answered.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openForBack } from "../game/backStack";

vi.mock("./Hatch", () => ({ Hatch: () => createElement("button", { id: "hatch-go" }, "Hatch") }));
// the full game never arrives
vi.mock("./gameParts", () => ({ loadGame: () => new Promise(() => {}) }));

const rects = Element.prototype.getClientRects;
afterEach(() => {
  Element.prototype.getClientRects = rects;
  document.body.innerHTML = "";
});

const observed = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));

describe("a dialog on a first visit's screen", () => {
  it("takes the keyboard's focus before the full game is in, and gives it back", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    // the test page has no layout: every element counts as drawn
    Element.prototype.getClientRects = () => [{}] as unknown as DOMRectList;
    const { FirstVisit } = await import("./FirstVisit");
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(FirstVisit, { handOver: () => {}, onFail: () => {} })));
    document.getElementById("hatch-go")!.focus();
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.innerHTML = `<button id="no">Not now</button><button id="yes">Use egg</button>`;
    document.body.append(dialog);
    await observed();
    expect(document.activeElement?.id, "the dialog's first control").toBe("no");
    expect(openForBack(), "held for the back button, once").toBe(1);
    dialog.remove();
    await observed();
    expect(document.activeElement?.id, "back on the hatch button").toBe("hatch-go");
    document.body.append(dialog);
    await observed();
    await act(async () => root.unmount());
    expect(openForBack(), "a dialog still open is let go with the screen").toBe(0);
  });
});
