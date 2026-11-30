/**
 * Journey 22, "Try it" right after a lesson, in every look. The first Pet School lesson is taught; the panel says what
 * brings the lesson about; "Try it" (or "Go and watch") is pressed and, where the lesson answers a care, that care is
 * given; then the room shows the lesson deciding: the THINKING strip is marked as the lesson's own. A second lesson,
 * built from chips, is put off with "Later": the panel goes and nothing is staged.
 */
import { type Page } from "@playwright/test";
import { dismiss, expect, hatch, sheet } from "../fixtures";
import { inEveryLook, snap } from "./play";

const J = "22-try-it";

/** The care the panel asks for, given as a player would. */
async function giveCare(page: Page, text: string): Promise<void> {
  const care = (
    [
      ["feed", /feed|eat|喂/i],
      ["play", /play|玩/i],
      ["clean", /clean|wash|洗/i],
      ["sleep", /sleep|rest|睡/i],
    ] as const
  ).find(([, re]) => re.test(text));
  if (!care) return;
  const b = page.locator(`.act[data-hint=${care[0]}]`);
  await b.click();
  if (care[0] === "feed")
    await page
      .locator(".sheet")
      .getByRole("button", { name: /^(Feed|喂食)[:：]/ })
      .first()
      .click();
  if (care[0] === "play" && (await page.locator(".game-list").count())) await page.keyboard.press("Escape");
  for (let i = 0; i < 3 && (await page.locator(".sheet").count()); i++) await page.keyboard.press("Escape");
}

inEveryLook("journey 22: try a lesson right after teaching it", (look) => async ({ player }) => {
  const p = await player(look);
  const { page } = p;
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");

  // the first lesson, taught
  await sheet(page, "mind");
  await page.locator(".levels .level-head[data-hint=teach]").first().click();
  await page.locator(".proposal button[data-hint=teach]").click();
  const panel = page.locator(".try-it");
  await expect(panel, "Try it offers itself after the lesson").toBeVisible({ timeout: 15_000 });
  const how = await panel.locator(".small").innerText();
  await snap(p, J, "offered");

  // tried, and seen deciding
  await panel.locator("[data-hint=try]").click();
  await expect(panel).toHaveCount(0);
  for (let i = 0; i < 3 && (await page.locator(".sheet").count()); i++) await page.keyboard.press("Escape");
  await giveCare(page, how);
  await expect(
    page.locator(".think.taught, .think .rule-tag.tag-taught").first(),
    `the lesson decides (${how})`,
  ).toBeVisible({ timeout: 120_000 });
  await snap(p, J, "fired");

  // a second lesson, put off
  await dismiss(page);
  await sheet(page, "mind");
  await page.locator("details.build summary").click();
  const builder = page.locator(".builder");
  await builder.locator(".vals").nth(1).locator(".val").nth(1).click();
  await builder.locator(".btn.primary", { hasText: p.t("Preview", "预览") }).click();
  await page.locator(".proposal button[data-hint=teach]").click();
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await panel.getByRole("button", { name: p.t("Later", "等会儿") }).click();
  await expect(panel, "Later puts it away").toHaveCount(0);
  await snap(p, J, "later");
});
