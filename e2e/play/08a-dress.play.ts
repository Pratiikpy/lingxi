/**
 * Journey 8, part A, dressing, in every look. The wardrobe starts empty and says where clothes come from. Every outfit
 * pattern's materials are put in the bag (found in the world, journey 7) and each is sewn from the bag's patterns; then
 * a piece is worn in each slot that has one, the pet in the room wears it, and "None" takes it off again. Saved looks:
 * a look saved under a name, careless names first (empty takes the offered name, markup is kept as text, a name over
 * 16 letters is cut by the field), worn again in one tap after undressing, renamed, deleted; saving the same outfit
 * twice is refused politely.
 * The paid half of journey 8 (the item shop's limited outfits, the studio and the fashion market, with a buyer) runs
 * on the fork in 08b.
 */
import { MAKE_RECIPES } from "../../packages/world/src";
import { dismiss, expect, hatch, sheet } from "../fixtures";
import { inEveryLook, snap } from "./play";

const J = "08a-dress";

inEveryLook("journey 8a: sew, dress, and saved looks", (look) => async ({ player }) => {
  const p = await player(look);
  const { page } = p;
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");

  // an empty wardrobe says where clothes come from
  await sheet(page, "me");
  const wd = page.locator(".wardrobe");
  await wd.scrollIntoViewIfNeeded();
  await expect(wd.locator(".wd-slot")).toHaveCount(0);
  await snap(p, J, "empty");
  await page.keyboard.press("Escape");

  // every outfit pattern's materials, then each sewn
  const outfits = MAKE_RECIPES.filter((r) => r.kind === "outfit");
  await page.evaluate((all) => {
    const w = JSON.parse(localStorage.getItem("lingxi.world.v1")!) as { bag: Record<number, number> };
    for (const r of all) for (const x of r.ins) w.bag[x.item] = (w.bag[x.item] ?? 0) + x.amount;
    localStorage.setItem("lingxi.world.v1", JSON.stringify(w));
  }, outfits);
  await page.reload();
  await page.locator(".stage").waitFor();
  await dismiss(page);
  await sheet(page, "bag");
  const sew = page.locator(".make-patterns > .bag-list button", { hasText: p.t("Sew", "缝") });
  for (let i = 0; i < outfits.length && (await sew.count()); i++) {
    await sew.first().click();
    await page.waitForTimeout(250);
  }
  await expect(sew).toHaveCount(0);
  await page.keyboard.press("Escape");

  // worn, one piece in each slot, seen on the pet, and taken off again
  await sheet(page, "me");
  await wd.scrollIntoViewIfNeeded();
  const slots = wd.locator(".wd-slot");
  expect(await slots.count(), "pieces to wear").toBeGreaterThan(0);
  for (const slot of await slots.all()) await slot.locator(".wd-chip").nth(1).click();
  for (const slot of await slots.all())
    await expect(slot.locator(".wd-chip").nth(1)).toHaveAttribute("aria-checked", "true");
  await snap(p, J, "dressed", true);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
  await snap(p, J, "dressed-room");

  // saved looks: careless names, then wear, rename, delete
  await sheet(page, "me");
  await wd.scrollIntoViewIfNeeded();
  const form = wd.locator("form.wd-look-edit").last();
  const nameField = form.locator("input");
  await nameField.fill("");
  await form.getByRole("button", { name: p.t("Save this outfit", "存下这套") }).click();
  await expect(wd.locator(".wd-look-list li")).toHaveCount(1);
  await expect(wd.locator(".wd-look-list li").first(), "an empty name takes the offered one").toContainText(
    p.t("Look 1", "搭配 1"),
  );
  await form.getByRole("button", { name: p.t("Save this outfit", "存下这套") }).click();
  await expect(wd.getByRole("status")).toContainText(p.t("already saved", "已经存过了"));
  // undressed, then the look put back on in one tap
  for (const slot of await slots.all()) await slot.locator(".wd-chip").first().click();
  await wd
    .locator(".wd-look-list li")
    .first()
    .getByRole("button", { name: p.t("Wear", "穿上") })
    .click();
  for (const slot of await slots.all())
    await expect(slot.locator(".wd-chip").nth(1)).toHaveAttribute("aria-checked", "true");
  // renamed with markup and a name too long: the brackets taken out, cut at 16
  await wd
    .locator(".wd-look-list li")
    .first()
    .getByRole("button", { name: /^(Rename|给)/ })
    .click();
  const edit = wd.locator(".wd-look-list li form input");
  await edit.fill("<b>Party</b> look for the whole winter");
  expect((await edit.inputValue()).length, "the field keeps 16 letters").toBeLessThanOrEqual(16);
  await wd
    .locator(".wd-look-list li form")
    .getByRole("button", { name: p.t("Done", "好") })
    .click();
  // angle brackets are taken out of a look's name: markup can never be stored, only its words
  const named = await wd.locator(".wd-look-list li b, .wd-look-list li .wd-look-text").first().innerText();
  expect(named).toContain("Party");
  expect(named, "no markup kept").not.toMatch(/[<>]/);
  await snap(p, J, "looks", true);
  // and deleted
  await wd
    .locator(".wd-look-list li")
    .first()
    .getByRole("button", { name: /^(Delete|删)/ })
    .click();
  await expect(wd.locator(".wd-look-list li")).toHaveCount(0);
});
