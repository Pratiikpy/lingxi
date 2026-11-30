/**
 * Journey 16, school and jobs, in every look. Time moves by the game's server clock (game/clock.ts).
 * - A baby: the games open with "Growing up" and a way to Pet School, which opens the Mind tab.
 * - A child (day 2): "School days".
 * - Grown (day 8): "Work". Three shifts a day, each thirty seconds of answering; each pays what it earned and says so,
 *   and the day's count falls. After the third, every job waits for tomorrow.
 * - The device's clock set back a day changes nothing: the pet is still grown and the day's shifts stay used.
 */
import { type Page } from "@playwright/test";
import { stageOf } from "../../packages/game/src/pet";
import { dismiss, expect, hatch, savedPet } from "../fixtures";
import { inEveryLook, snap } from "./play";

const J = "16-school-jobs";
const DAY = 86_400_000;
let later = 0;
async function at(page: Page, ms: number): Promise<void> {
  later = ms;
  await page.unroute("**/api/time").catch(() => {});
  await page.route("**/api/time", (r) => r.fulfill({ json: { now: Date.now() + later } }));
  await page.reload();
  await page.locator(".stage").waitFor({ timeout: 120_000 });
  await page.waitForTimeout(900);
  await dismiss(page);
}
/** A player back with the pet: medicine if it is ill, awake if asleep, then fed and washed. */
async function nurse(page: Page): Promise<void> {
  const act = (id: string) => page.locator(`.act[data-hint=${id}]`);
  for (let i = 0; i < 3 && (await page.locator(".sheet").count()); i++) await page.keyboard.press("Escape");
  if (await act("medicine").count()) {
    await act("medicine").click();
    await page.waitForTimeout(600);
  }
  if ((await act("sleep").innerText()).match(/Wake|醒/)) await act("sleep").click();
  await act("feed").click();
  const food = page.locator(".sheet").getByRole("button", { name: /^(Feed|喂食)[:：]/ });
  if (
    await food
      .first()
      .waitFor({ timeout: 8_000 })
      .then(
        () => true,
        () => false,
      )
  )
    await food.first().click();
  for (let i = 0; i < 3 && (await page.locator(".sheet").count()); i++) await page.keyboard.press("Escape");
  if (await act("clean").isEnabled()) await act("clean").click();
  await page.waitForTimeout(500);
  // and a quick game, as a daily player plays: whatever the score, a finished game cheers it up (sim.ts, play)
  await act("play").click();
  await page.locator(".game-card").nth(1).click();
  const pads = page.locator(".pads .pad");
  await expect(pads.first()).toBeEnabled({ timeout: 20_000 });
  for (let i = 0; i < 10 && !(await page.locator(".game-result").count()); i++) {
    await pads
      .nth(i % 4)
      .click({ timeout: 5_000 })
      .catch(() => {});
    await page.waitForTimeout(300);
  }
  await expect(page.locator(".game-result")).toBeVisible({ timeout: 30_000 });
  for (let i = 0; i < 3 && (await page.locator(".sheet").count()); i++) await page.keyboard.press("Escape");
}

const games = async (page: Page) => {
  for (let i = 0; i < 3 && (await page.locator(".sheet").count()); i++) await page.keyboard.press("Escape");
  await page.locator(".act[data-hint=play]").click();
  await page.locator(".life-card").waitFor();
};

inEveryLook("journey 16: school while little, shifts when grown", (look) => async ({ player }) => {
  const p = await player(look);
  const { page } = p;
  later = 0;
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");

  // a baby: growing up, and the way to school
  await games(page);
  await expect(page.locator(".life-card")).toContainText(p.t("Growing up", "长大中"));
  await snap(p, J, "baby");
  await page.locator(".life-card button").click();
  await expect(page.locator(".levels"), "Pet School is the Mind tab").toBeVisible();

  // a child: school days
  await at(page, 1 * DAY + 60_000);
  await nurse(page);
  await games(page);
  await expect(page.locator(".life-card")).toContainText(p.t("School days", "上学的日子"));
  await snap(p, J, "child");

  // grown: looked after every day for a week, as a player who comes back daily
  for (let d = 2; d <= 7; d++) {
    await at(page, d * DAY + 60_000);
    await nurse(page);
  }
  await at(page, 7 * DAY + 12 * 3_600_000);
  await nurse(page);
  const saved = (await savedPet(page)) as { bornAt: number; stalledBeats?: number };
  expect(
    stageOf(saved, Date.now() + later),
    `grown after a week of daily care (stalled ${saved.stalledBeats ?? 0} beats)`,
  ).toBe("adult");
  await games(page);
  await expect(page.locator(".life-card .label")).toHaveText(p.t("Work", "打工"));
  for (let shift = 1; shift <= 3; shift++) {
    // a tired pet falls asleep between shifts; the games say so, and a player wakes it first
    if (await page.locator(".life-card .warn").count()) {
      await page.keyboard.press("Escape");
      await page.locator(".act[data-hint=sleep]").click();
      await page.waitForTimeout(500);
      await games(page);
    }
    await page.locator(".job-card").first().click();
    const until = Date.now() + 40_000;
    while (Date.now() < until && (await page.locator(".shift-choice").count()))
      await page
        .locator(".shift-choice")
        .first()
        .click({ timeout: 2_000 })
        .catch(() => {});
    await expect(page.locator(".life-done"), `shift ${shift} is paid and said`).toBeVisible({ timeout: 15_000 });
    if (shift === 1) await snap(p, J, "shift-paid");
    await expect(page.locator(".life-card .small").first()).toContainText(
      p.t(`${3 - shift} of 3 left today`, `${3 - shift} / 3 班`),
    );
  }
  for (const card of await page.locator(".job-card").all()) await expect(card, "no fourth shift today").toBeDisabled();
  await snap(p, J, "day-done");

  // the device's clock set back a day (the server's time is real and cannot be): the game keeps its own time, the
  // pet is still grown, and the day's three shifts are not given back
  await page.addInitScript(() => {
    const real = Date.now;
    Date.now = () => real() - 86_400_000;
  });
  await page.reload();
  await page.locator(".stage").waitFor({ timeout: 120_000 });
  await page.waitForTimeout(1200);
  await dismiss(page);
  await games(page);
  await expect(page.locator(".life-card .label"), "still grown").toHaveText(p.t("Work", "打工"));
  expect(await page.locator(".job-card").count(), "the jobs are listed").toBeGreaterThan(0);
  for (const card of await page.locator(".job-card").all())
    await expect(card, "turning the clock back gives no shift back").toBeDisabled();
  await snap(p, J, "clock-back");
});
