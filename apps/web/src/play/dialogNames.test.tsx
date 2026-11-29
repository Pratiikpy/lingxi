// @vitest-environment happy-dom
/**
 * R93: a dialog that covers the game has a name, so a screen reader says what it is about when it opens. Five of the
 * game's one-sentence message dialogs (a damaged gift, spar or sitting link, a family that cannot form) and the save
 * overlay had none; each is now named by its sentence, or by its heading. Drawn here from a damaged gift link, in both
 * languages: the dialog's accessible name is the message the player reads.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createElement } from "react";
import { leave, show, visit } from "../game/testGame";

afterEach(() => {
  leave();
  history.replaceState(null, "", location.pathname);
  document.body.innerHTML = "";
});

const nameOf = (el: Element): string =>
  (el.getAttribute("aria-labelledby") ?? "")
    .split(/\s+/)
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ")
    .trim();

describe("a message dialog is named by its message (R93)", () => {
  for (const [lang, said] of [
    ["en", "This gift's link is damaged and can't be opened."],
    ["zh", "这份礼物的链接坏了，打不开。"],
  ] as const) {
    it(`a damaged gift link (${lang})`, async () => {
      await visit({ at: Date.UTC(2026, 10, 29, 9) });
      const { useLang } = await import("../i18n");
      useLang.setState({ lang });
      history.replaceState(null, "", `${location.pathname}#gift=lxg1.not-a-gift`);
      const { GiftArrival } = await import("./Gift");
      await show(createElement(GiftArrival));
      const dialog = document.querySelector('[role="dialog"]');
      expect(dialog, "the damaged link's dialog is shown").not.toBeNull();
      expect(dialog!.getAttribute("aria-modal")).toBe("true");
      expect(nameOf(dialog!)).toBe(said);
    });
  }
});
