/**
 * Journey 17, the bag's sewing and building patterns, in every look. A new bag can make nothing: one plain line says
 * what to do, and every pattern waits in the fold naming what it takes. Then the things one pattern takes are in the
 * bag (found on walks and in places, journey 7; put in the save here so this journey does not depend on luck), and the
 * pattern comes first with its button; it is made, the bag gives up exactly what it took, and the pattern moves to the
 * fold marked Made, with no button.
 */
import { MAKE_RECIPES } from "../../packages/world/src";
import { dismiss, expect, hatch, sheet } from "../fixtures";
import { bagOf } from "../helpers/browser";
import { inEveryLook, snap } from "./play";

const J = "17-patterns";

inEveryLook("journey 17: sew and build from the bag's patterns", (look) => async ({ player }) => {
  const p = await player(look);
  const { page } = p;
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");

  // nothing to make yet, said plainly; the fold lists every pattern
  await sheet(page, "bag");
  const patterns = page.locator(".make-patterns");
  await patterns.scrollIntoViewIfNeeded();
  await expect(patterns.locator(".make-none")).toBeVisible();
  await patterns.locator(".make-later summary").click();
  await expect(patterns.locator(".make-later .bag-item")).toHaveCount(MAKE_RECIPES.length);
  await expect(patterns.locator(".make-later button"), "no button it cannot use").toHaveCount(0);
  await snap(p, J, "nothing-yet", true);
  await page.keyboard.press("Escape");

  // the things the first pattern takes, in the bag
  const r = MAKE_RECIPES[0]!;
  await page.evaluate((ins) => {
    const w = JSON.parse(localStorage.getItem("lingxi.world.v1")!) as { bag: Record<number, number> };
    for (const x of ins) w.bag[x.item] = (w.bag[x.item] ?? 0) + x.amount;
    localStorage.setItem("lingxi.world.v1", JSON.stringify(w));
  }, r.ins);
  await page.reload();
  await page.locator(".stage").waitFor();
  await dismiss(page);
  const before = await bagOf(page);

  // it comes first, with its button, and is made
  await sheet(page, "bag");
  await patterns.scrollIntoViewIfNeeded();
  const make = patterns.locator(":scope > .bag-list button.btn.primary").first();
  await expect(make).toBeVisible();
  await snap(p, J, "ready");
  await make.click();
  await page.waitForTimeout(700);
  const after = await bagOf(page);
  for (const x of r.ins)
    expect((after[String(x.item)] ?? 0) + x.amount, `item ${x.item} taken exactly`).toBe(before[String(x.item)] ?? 0);

  // and it waits in the fold, made
  await patterns.locator(".make-later summary").click();
  await expect(patterns.locator(".make-later .is-made .make-made")).toHaveCount(1);
  await snap(p, J, "made", true);
});
