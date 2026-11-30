/**
 * Journey 18, home, in every look. Decorate: the bar opens beside the room, a piece is bought and placed on the floor,
 * the coins go down by its price, Done closes the bar, and the piece is still there after a reload. Then the room's
 * familiarity chip: "Look around" raises what the pet knows of the room, the chip counts it, and tapping the chip says
 * what it means (the P4 fix, in the notice lane, not covered).
 */
import { type Page } from "@playwright/test";
import { dismiss, expect, hatch } from "../fixtures";
import { inEveryLook, snap } from "./play";

const J = "18-home";
const coins = (page: Page) =>
  page.evaluate(() => (JSON.parse(localStorage.getItem("lingxi.world.v1")!) as { coins: number }).coins);
const placed = (page: Page) =>
  page.evaluate(
    () =>
      (JSON.parse(localStorage.getItem("lingxi.world.v1")!) as { decor?: { placed?: unknown[] } }).decor?.placed
        ?.length ?? 0,
  );

inEveryLook("journey 18: decorate home, and get to know the room", (look) => async ({ player }) => {
  const p = await player(look);
  const { page } = p;
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");

  // decorate: a piece bought, placed, kept
  await page.locator(".room-pill button", { hasText: p.t("Decorate", "布置") }).click();
  const bar = page.locator(".decor-bar");
  await expect(bar).toBeVisible();
  await snap(p, J, "decorate-open");
  const had = await coins(page);
  await bar
    .locator(".decor-piece.shop")
    .filter({ hasText: p.t("15 coins", "15 金币") })
    .first()
    .click();
  const stage = (await page.locator(".stage").boundingBox())!;
  await page.mouse.click(stage.x + stage.width * 0.3, stage.y + stage.height * 0.75);
  await expect(bar.locator(".decor-count")).toContainText(p.t("1 of ", "已摆 1/"));
  expect(await coins(page), "the piece cost its price").toBe(had - 15);
  await snap(p, J, "placed");
  await bar.getByRole("button", { name: p.t("Done", "完成") }).click();
  await expect(bar).toHaveCount(0);
  await page.reload();
  await page.locator(".stage").waitFor();
  await dismiss(page);
  expect(await placed(page), "the piece is still there").toBe(1);
  await snap(p, J, "kept");

  // the room's familiarity: looked around, counted, explained
  const chip = page.locator("button.familiar");
  const before = await chip.innerText();
  await page.getByRole("button", { name: p.t("Look around", "四处找找") }).click();
  await expect.poll(() => chip.innerText(), { message: "the chip counts what it knows" }).not.toBe(before);
  await chip.click();
  const why = page.locator(".notice-lane .familiar-why");
  await expect(why, "the chip says what it means").toBeVisible();
  await snap(p, J, "familiar-why");
});
