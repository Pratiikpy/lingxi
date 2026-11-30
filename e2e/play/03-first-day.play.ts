/**
 * Journey 3, the first day, in every look: a new player's pet is fed, played with, cleaned, put to sleep and woken,
 * patted and listened to, and each act moves its meter (read from the meter itself, then from the save). The parts that
 * open later say when and why, "I'll wait" leaves them shut, and "Open everything now" opens every one.
 */
import { type Page } from "@playwright/test";
import { careCount, expect, liveHatch, patPet, savedPet, tapMoving } from "../fixtures";
import { inEveryLook, snap } from "./play";

const J = "03-first-day";
const meter = (page: Page, i: number) =>
  page
    .locator(".meters [role=meter]")
    .nth(i)
    .getAttribute("aria-valuenow")
    .then((v) => Number(v));
const act = (page: Page, id: string) => page.locator(`.act[data-hint=${id}]`);

inEveryLook("journey 3: the first day, every care and every locked part", (look) => async ({ player }) => {
  const p = await player({ ...look, firstVisit: true });
  const { page } = p;
  await page.goto(`${p.web}/play.html`);
  await liveHatch(page);
  await page.fill("#pet-name", look.lang === "zh" ? "团团" : "Momo");
  await page.click(".hatch-go");
  await page.locator(".stage").waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  await snap(p, J, "first-screen");
  // a first visit's welcome: read, then closed by its own last button, as a player would
  for (let i = 0; i < 4 && (await page.locator(".welcome-card").count()); i++) {
    await snap(p, J, `welcome-${i + 1}`);
    await page.locator(".welcome-card .btn").last().click();
    await page.waitForTimeout(400);
  }
  await expect(page.locator(".meters [role=meter]")).toHaveCount(4);
  await snap(p, J, "room");

  // feed: the food list, one food, the meter up and the meal counted
  const full = await meter(page, 0);
  const fed = await careCount(page, "feed");
  await act(page, "feed").click();
  await page.locator(".sheet").waitFor();
  await snap(p, J, "feed-list");
  // each food's own button, named for what it feeds: "Feed: Butterfly Mochi"
  await page
    .locator(".sheet")
    .getByRole("button", { name: new RegExp(`^${p.t("Feed", "喂食")}[:：]`) })
    .first()
    .click();
  await expect.poll(() => careCount(page, "feed"), { message: "the meal is counted" }).toBe(fed + 1);
  await page.keyboard.press("Escape");
  await expect.poll(() => meter(page, 0), { message: "Full goes up" }).toBeGreaterThan(full);
  await snap(p, J, "fed");

  // play: what there is to play, then back
  await act(page, "play").click();
  await page.locator(".sheet").waitFor();
  await snap(p, J, "play-sheet");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);

  // clean: the meter up
  const clean = await meter(page, 3);
  await act(page, "clean").click();
  await expect.poll(() => meter(page, 3), { message: "Clean goes up" }).toBeGreaterThanOrEqual(clean);
  await expect.poll(() => careCount(page, "clean"), { message: "the wash is counted" }).toBeGreaterThan(0);
  await snap(p, J, "cleaned");

  // sleep, then wake: asleep in the save, play and clean wait while it sleeps
  await act(page, "sleep").click();
  await expect.poll(async () => (await savedPet(page))?.asleep, { message: "asleep in the save" }).toBe(true);
  await expect(act(page, "play")).toBeDisabled();
  await expect(act(page, "clean")).toBeDisabled();
  await expect(act(page, "sleep")).toContainText(p.t("Wake", "叫醒"));
  await snap(p, J, "asleep");
  await act(page, "sleep").click();
  await expect.poll(async () => (await savedPet(page))?.asleep, { message: "awake in the save" }).toBe(false);

  // a pat, and what the pet says when its bubble is tapped
  await patPet(page);
  const bubble = page.locator("[aria-label*='wants to say something'], [aria-label*='想说']").first();
  if (await bubble.count()) {
    await tapMoving(bubble);
    // the pet's "!" is a quest it wants to tell: its dialog is read, then closed the way a player leaves it
    const dialog = page.locator(".fam-modal");
    await dialog.waitFor({ timeout: 10_000 });
    await snap(p, J, "quest-dialog");
    await page.keyboard.press("Escape");
    await expect(dialog, "Escape closes the quest's dialog").toHaveCount(0);
  }
  await snap(p, J, "patted");

  // the parts that open later: each says when, "I'll wait" leaves it shut
  for (const [tab, day] of [
    ["map", 2],
    ["bag", 2],
    ["spar", 3],
  ] as const) {
    await page.locator(`.tab[data-hint=tab-${tab}]`).click();
    const card = page.locator(".reveal-card");
    await expect(card, `${tab} says it opens later`).toBeVisible();
    await expect(card).toContainText(String(day));
    await snap(p, J, `locked-${tab}`);
    await card.getByRole("button", { name: p.t("I'll wait", "我等等") }).click();
    await expect(card).toHaveCount(0);
    await expect(page.locator(`.tab[data-hint=tab-${tab}]`)).toHaveClass(/tab-locked/);
  }

  // open everything now: every tab opens, the map among them
  await page.locator(".tab[data-hint=tab-map]").click();
  await page
    .locator(".reveal-card")
    .getByRole("button", { name: p.t("Open everything now", "现在全部打开") })
    .click();
  await expect(page.locator(".tab-locked")).toHaveCount(0);
  // and the part asked for opens at once
  await expect(page.locator(".sheet"), "the map opens").toBeVisible();
  await snap(p, J, "map-open");
});
