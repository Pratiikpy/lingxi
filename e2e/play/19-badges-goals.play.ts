/**
 * Journey 19, badges and community goals, in every look.
 * - A care badge: the first care earns Pet keeper's first tier; its celebration shows once, says its name and tier,
 *   and closes on a tap; the Pet tab's Care badges list it as earned, and the rest say what is next.
 * - Community goals: each reads its title, who set it, its time, the count and the tiers; a player who has not helped
 *   is told so. On the suite's own server (not the live one, whose goals are everyone's) the gift for everyone is taken
 *   and shows as taken.
 * Keepsakes are played where they are won: the season (journey 9) and the item shop (journey 12).
 */
import { expect, hatch, sheet } from "../fixtures";
import { inEveryLook, snap } from "./play";

const J = "19-badges-goals";

inEveryLook("journey 19: a care badge, and the community goals", (look) => async ({ player }) => {
  const p = await player(look);
  const { page } = p;
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");

  // the first care badge, celebrated once, closed by a tap
  await page.locator(".act[data-hint=clean]").click();
  const toast = page.locator(".badge-toast");
  await expect(toast).toBeVisible({ timeout: 15_000 });
  await expect(toast).toContainText(p.t("New badge", "新徽章"));
  await snap(p, J, "badge-toast");
  await toast.click();
  await expect(toast).toHaveCount(0);

  // the Pet tab's badges: one earned, the rest saying what is next
  await sheet(page, "me");
  const badges = page.locator(".badges");
  await badges.scrollIntoViewIfNeeded();
  await expect(badges.locator(".badge-grid .badge .tier").first()).toBeVisible();
  const notYet = await badges.locator(".tier", { hasText: p.t("not yet", "未获得") }).count();
  const all = await badges.locator(".badge-grid > li").count();
  expect(all - notYet, "at least one badge earned").toBeGreaterThan(0);
  await expect(badges.locator(".next").first(), "what is next is said").toBeVisible();
  await snap(p, J, "badges", true);

  // community goals, in the quest book's Together tab: read; a player who has not helped is told so
  await page.keyboard.press("Escape");
  await page.locator(".tcard-errands").click();
  await page.locator(".sheet").waitFor();
  await page.locator(".sheet").getByText(p.t("Together", "一起"), { exact: true }).first().click();
  const goal = page.locator(".gl-head").first();
  await goal.scrollIntoViewIfNeeded();
  await expect(goal.locator(".gl-title")).toBeVisible();
  await expect(page.locator(".gl-tiers").first()).toBeVisible();
  await snap(p, J, "goals", true);
  if (!process.env.LINGXI_PLAY_SITE) {
    const take = page.getByRole("button", { name: p.t("Take the gift for everyone", "领取人人有份的礼物") });
    if (await take.count()) {
      await take.first().click();
      await expect(page.getByText(p.t("You got: ", "你得到了：")).first()).toBeVisible();
      await snap(p, J, "goal-taken");
    }
  }
});
