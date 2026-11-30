/**
 * Journey 14, coming back, in every look. Time moves by the game's server clock (game/clock.ts).
 * - The page closed and opened again a minute later: the same pet, its needs where they were, no "while you were away".
 * - The next day: "While you were away" says how long, who came by and what it did; Welcome back closes it.
 * - A week away: the same, and the room is back within seconds.
 * - A second tab: it says the game is open in another tab and plays nothing; "Play here" moves the game to it, and the
 *   first tab stops.
 */
import { type Page } from "@playwright/test";
import { dismiss, expect, hatch, savedPet } from "../fixtures";
import { inEveryLook, snap } from "./play";

const J = "14-come-back";
const DAY = 86_400_000;
async function at(page: Page, ms: number): Promise<number> {
  await page.unroute("**/api/time").catch(() => {});
  await page.route("**/api/time", (r) => r.fulfill({ json: { now: Date.now() + ms } }));
  const t = Date.now();
  await page.reload();
  await page.locator(".stage").waitFor({ timeout: 120_000 });
  await page.waitForTimeout(1200);
  return Date.now() - t;
}
const away = (page: Page) => page.getByRole("dialog", { name: /While you were away|你不在的时候/ });

inEveryLook("journey 14: come back after a minute, a day, a week; a second tab", (look) => async ({ player }) => {
  const p = await player(look);
  const { page } = p;
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");
  const born = ((await savedPet(page)) as { bornAt: number }).bornAt;

  // a minute later: the same pet, nothing to report
  await at(page, 60_000);
  expect(((await savedPet(page)) as { bornAt: number }).bornAt, "the same pet").toBe(born);
  await expect(away(page)).toHaveCount(0);

  // the next day
  await at(page, DAY);
  await expect(away(page)).toBeVisible();
  await expect(away(page)).toContainText(p.t("24 hours", "24 小时"));
  await snap(p, J, "next-day");
  await away(page)
    .getByRole("button", { name: p.t("Welcome back", "我回来啦") })
    .click();
  await expect(away(page)).toHaveCount(0);

  // a week
  const wait = await at(page, 8 * DAY);
  await expect(away(page)).toBeVisible();
  await snap(p, J, "a-week");
  expect(wait, `back in the room in ${wait} ms`).toBeLessThan(15_000);
  await dismiss(page);

  // a second tab
  const b = await p.ctx.newPage();
  await b.goto(`${p.web}/play.html`);
  await b.locator(".save-screen").waitFor({ timeout: 30_000 });
  await expect(b.locator(".save-card h1")).toContainText(p.t("open in another tab", "另一个标签页"));
  await snap({ ...p, page: b }, J, "second-tab");
  await b.locator("button", { hasText: /^(Play here|在这里玩)$/ }).click();
  await b.locator(".stage").waitFor({ timeout: 30_000 });
  await expect(page.locator(".save-screen"), "the first tab stops").toBeVisible({ timeout: 30_000 });
  await b.close();
});
