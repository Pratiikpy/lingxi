/**
 * Journey 24, settings and switches, in every look. Sound off and on again (the header says which, and the choice is
 * kept over a reload); the language switched mid-game, every word on the room changing and the pet's name kept, and
 * switched back; the other colour scheme taken while playing; the reminders panel and its button (subscribing needs a
 * real browser profile: Playwright's are incognito, where Chrome refuses push); and reduced motion, under which the room still draws and works.
 */
import { expect, hatch, sheet } from "../fixtures";
import { inEveryLook, snap } from "./play";

const J = "24-settings";

inEveryLook("journey 24: sound, language, colours, reminders, reduced motion", (look) => async ({ player }) => {
  const p = await player(look);
  const { page } = p;
  const name = look.lang === "zh" ? "团团" : "Momo";
  await hatch(p, name);

  // sound: off, kept over a reload, on again
  const sound = page.locator("header .round-btn[aria-pressed]");
  const was = await sound.getAttribute("aria-pressed");
  await sound.click();
  await expect(sound).not.toHaveAttribute("aria-pressed", was!);
  await page.reload();
  await page.locator(".stage").waitFor();
  await expect(sound, "the sound choice is kept").not.toHaveAttribute("aria-pressed", was!);
  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", was!);

  // the language, switched mid-game and back
  const other = look.lang === "en" ? "zh" : "en";
  const feed = { en: /^Feed$/, zh: /^喂食$/ } as const;
  await page.locator("header .round-btn[lang]").click();
  await expect(page.locator(".act[data-hint=feed]")).toHaveText(feed[other]);
  await expect(page.locator("header"), "the name is the pet's, in either language").toContainText(name);
  await snap(p, J, "language-switched");
  await page.locator("header .round-btn[lang]").click();
  await expect(page.locator(".act[data-hint=feed]")).toHaveText(feed[look.lang]);

  // the other colour scheme, taken while playing
  await page.emulateMedia({ colorScheme: look.scheme === "light" ? "dark" : "light" });
  await page.waitForTimeout(600);
  await snap(p, J, "scheme-switched");
  await page.emulateMedia({ colorScheme: look.scheme });

  // reminders: asked for, or the honest note
  await sheet(page, "me");
  const reminders = page.locator(".reminders");
  await reminders.scrollIntoViewIfNeeded();
  await expect(reminders).toBeVisible();
  // turning reminders on asks the browser for push, which Playwright's browsers refuse as an incognito window does
  // (Chrome logs it): the panel is read and its button checked, and subscribing waits for a real browser profile
  await expect(reminders.locator("button").first(), "a way to turn them on").toBeEnabled();
  await expect(reminders.locator(".small").first()).toBeVisible();
  await snap(p, J, "reminders");
  await page.keyboard.press("Escape");

  // reduced motion: the room still draws and every care works
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await page.locator(".stage").waitFor();
  await page.waitForTimeout(800);
  await expect(page.locator(".act[data-hint=play]")).toBeEnabled();
  await snap(p, J, "reduced-motion");
});
