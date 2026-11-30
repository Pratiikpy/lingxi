/**
 * Journey 9, spar and season, in every look. A spar with no lesson: the fight plays, the result says who won, the
 * record counts one, and a win pays. The coach watches the replay and, where one of its fight lessons helps, it is
 * taught from the result ("Learned! Try a rematch."); the rematch counts a second spar; "Watch it again" replays it.
 * The season: a pet that lives only in the browser enters this week openly, and the game says what its entry can win;
 * the entry is in the server's season store. (A pet kept on X Layer entering proven is journey 12.)
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, hatch, sheet } from "../fixtures";
import { inEveryLook, snap } from "./play";

const J = "09-spar-season";
type Records = Record<string, { w: number; l: number; d: number }>;
const spars = (page: import("@playwright/test").Page) =>
  page.evaluate(() =>
    Object.values(JSON.parse(localStorage.getItem("lingxi.spar.v1") ?? "{}") as Records).reduce(
      (n, r) => n + r.w + r.l + r.d,
      0,
    ),
  );

inEveryLook("journey 9: spar, the coach's lesson, rematch, the season", (look) => async ({ player, run }) => {
  const p = await player(look);
  const { page } = p;
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");

  // a spar with no lesson
  await sheet(page, "spar");
  await snap(p, J, "partners", true);
  const partner = page.locator(".sp-partners .sp-partner").nth(1);
  await partner.scrollIntoViewIfNeeded();
  await partner.click();
  await expect(page.locator(".sp-fight")).toBeVisible();
  await snap(p, J, "fight");
  const result = page.locator(".sp-result");
  await result.waitFor({ timeout: 90_000 });
  expect(await spars(page), "one spar counted").toBe(1);
  await snap(p, J, "result", true);

  // the coach: watched, and its lesson taught where it has one
  const coach = page.locator(".sp-coach");
  await expect(coach.locator(".small", { hasText: /watching|在看回放/ })).toHaveCount(0, { timeout: 60_000 });
  const teach = coach.locator(".btn.primary");
  if (await teach.count()) {
    await teach.click();
    await expect(coach.locator(".sp-ok")).toBeVisible();
  }
  await snap(p, J, "coach", true);

  // the rematch counts a second spar; then "Watch it again" replays it and counts nothing, and Close goes back to the list
  await result.locator(".row .btn.primary").first().click();
  await expect(page.locator(".sp-fight")).toBeVisible();
  await result.waitFor({ timeout: 90_000 });
  expect(await spars(page), "the rematch counts").toBe(2);
  await snap(p, J, "rematch", true);
  await result.getByRole("button", { name: p.t("Watch it again", "再看一遍") }).click();
  await expect(page.locator(".sp-fight")).toBeVisible();
  await result.waitFor({ timeout: 90_000 });
  expect(await spars(page), "watching again counts nothing").toBe(2);
  await snap(p, J, "replay");
  await page
    .locator(".sp-result")
    .getByRole("button", { name: p.t("Close", "关闭") })
    .click();
  await expect(page.locator(".sp-partners").first()).toBeVisible();

  // the season: entered openly from the browser. Not on the live site, whose season table is every player's: a test
  // pet must not enter it
  if (process.env.LINGXI_PLAY_SITE) return;
  await page.locator(".ss-prize").scrollIntoViewIfNeeded();
  const enter = page.locator(".ss-card .ss-head .btn.primary");
  await enter.scrollIntoViewIfNeeded();
  await enter.click();
  const note = page.locator(".ss-note");
  await expect(note).toBeVisible({ timeout: 180_000 });
  await snap(p, J, "season", true);
  if (!process.env.LINGXI_PLAY_SITE) {
    const weeks = join(run.dir, "stores", "season.json.d");
    const entries = readdirSync(weeks)
      .filter((n) => n.endsWith(".json"))
      .flatMap((n) => (JSON.parse(readFileSync(join(weeks, n), "utf8")) as { entries: unknown[] }).entries);
    expect(entries.length, "the entry is in the server's season store").toBeGreaterThan(0);
  }
});
