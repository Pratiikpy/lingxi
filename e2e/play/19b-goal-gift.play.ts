/**
 * Journey 19, part B, taking a community goal's gifts, in every look. Which tiers a goal has reached and what each
 * wallet gave are counted by the server from X Layer's events (services/api/src/goals.ts, its own tests); taking them
 * is the player's, in the browser. The server's answer is the real one with the first goal complete and this player a
 * helper, as when a goal finishes with them in it; then the player takes the tiers they helped reach and the gift for
 * everyone, sees what came, finds it in the save, and cannot take either twice (not even after a reload).
 */
import { type Page } from "@playwright/test";
import { GOALS } from "../../packages/world/src";
import { dismiss, expect, hatch } from "../fixtures";
import { inEveryLook, snap } from "./play";

const J = "19b-goal-gift";
const world = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("lingxi.world.v1")!) as Record<string, unknown>);

async function together(page: Page, t: (en: string, zh: string) => string): Promise<void> {
  for (let i = 0; i < 3 && (await page.locator(".sheet").count()); i++) await page.keyboard.press("Escape");
  await page.locator(".tcard-errands").click();
  await page.locator(".sheet").waitFor();
  await page.locator(".sheet").getByText(t("Together", "一起"), { exact: true }).first().click();
  await page.locator(".gl-head").first().waitFor({ timeout: 30_000 });
}

inEveryLook("journey 19b: take a finished goal's gifts, once", (look) => async ({ player }) => {
  const p = await player(look);
  const { page } = p;
  const g = GOALS[0]!;
  // the server's own answer, with the first goal finished and this player among its helpers
  await page.route("**/api/goals*", async (route) => {
    // a refresh still on its way when the test ends is let go, not failed
    const real = await route.fetch().catch(() => null);
    if (!real) return route.abort().catch(() => {});
    const body = (await real.json()) as { goals: Array<Record<string, unknown>> };
    body.goals = body.goals.map((r) =>
      r.id === g.id ? { ...r, state: "complete", total: g.target, mine: Math.max(1, Math.floor(g.target / 5)) } : r,
    );
    await route.fulfill({ response: real, json: body }).catch(() => {});
  });
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");
  await page.waitForTimeout(4_000);
  await together(page, p.t);
  const card = page.locator(".sheet li.gl").first();
  await expect(card.locator(".gl-actions .btn.primary"), "the tiers it helped reach wait to be taken").toContainText(
    p.t("Take", "领取"),
  );
  await snap(p, J, "finished", true);

  // the tiers this player helped reach
  const before = JSON.stringify(await world(page));
  await card.locator(".gl-actions .btn.primary").click();
  await expect(card.locator(".gl-got")).toContainText(p.t("You got: ", "你得到了："));
  // and the gift for everyone
  await card.getByRole("button", { name: p.t("Take the gift for everyone", "领取人人有份的礼物") }).click();
  await expect(card.locator(".gl-got")).toBeVisible();
  await snap(p, J, "taken", true);
  const after = await world(page);
  expect(JSON.stringify(after), "the gifts are in the save").not.toBe(before);
  const claims = JSON.stringify((after as { goalClaims?: unknown; claims?: unknown }).goalClaims ?? after);
  expect(claims, "the goal is marked taken").toContain(g.id);

  // never twice, not even after a reload
  await page.reload();
  await page.locator(".stage").waitFor();
  await dismiss(page);
  await page.waitForTimeout(4_000);
  await together(page, p.t);
  await expect(page.locator(".sheet li.gl").first().locator(".gl-actions button")).toHaveCount(0);
  await snap(p, J, "taken-once", true);
});
