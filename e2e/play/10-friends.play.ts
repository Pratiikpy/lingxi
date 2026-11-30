/**
 * Journey 10, friends, played by two players in two isolated browsers: A in the look under test, B in the other
 * language on the other size. B's pet visits A's home live (by the visit link). A sees B in the room and the bar's
 * count; picking B opens B's card with the bond's name. A heart raises the bond and both pets keep the moment; a spar with
 * B's pet plays at once, a friendly match that pays nothing; asking to raise a little one together is refused while both are babies, and the reason
 * is said. Then a pet letter goes from A to B over TapeRelay and arrives checked, and B's reply comes back.
 * Gifts, red packets and pet-sitting are paid or on-chain and are played in journey 10b on the fork.
 */
import { type Page } from "@playwright/test";
import { dismiss, expect, hatch } from "../fixtures";
import { stored } from "../helpers/browser";
import { spotFor, tapVisitor } from "../helpers/room";
import { inEveryLook, snap } from "./play";

const J = "10-friends";
const bonds = (page: Page) => page.evaluate(() => localStorage.getItem("lingxi.friends.v1") ?? "");
async function letters(page: Page): Promise<void> {
  await page.locator(".mail-btn").click();
  await page.getByRole("tab", { name: /Pet letters|宠物的信/ }).click();
  await page.locator(".pet-letters").waitFor();
}
const identity = (page: Page) =>
  page.waitForFunction(
    () =>
      /@relay[1-5]\.taperelay\.com$/.test(JSON.parse(localStorage.getItem("lingxi.letters.v1") ?? "{}").account ?? ""),
    undefined,
    { timeout: 60_000 },
  );

inEveryLook("journey 10: a friend visits, hearts, spar, family, letters", (look) => async ({ player }) => {
  const a = await player(look);
  const b = await player({
    lang: look.lang === "en" ? "zh" : "en",
    scheme: look.scheme,
    size: look.size === "phone" ? "desktop" : "phone",
    wallet: 1,
  });
  await hatch(a, look.lang === "zh" ? "团团" : "Momo");
  await hatch(b, "Lulu");
  for (const x of [a, b]) {
    await letters(x.page);
    await identity(x.page);
    await x.page.keyboard.press("Escape");
  }

  // B visits A's home
  const idA = (await stored(a.page, "lingxi.player.v1"))!;
  const idB = (await stored(b.page, "lingxi.player.v1"))!;
  await b.page.goto(`${b.web}/play.html?visit=${idA}`);
  await b.page.locator(".stage").waitFor();
  await dismiss(b.page);
  await expect(a.page.locator(".social .here"), "A's bar counts the visitor").toContainText(/1/, { timeout: 30_000 });
  const card = a.page.locator(".visitor-card");
  for (let i = 0; i < 20 && !(await card.isVisible()); i++) {
    await tapVisitor(a.page, spotFor(idB), { nth: i });
    await a.page.waitForTimeout(400);
  }
  await expect(card.locator("b")).toHaveText("Lulu");
  await snap(a, J, "card");

  // a heart: the bond grows on both sides
  const before = await bonds(a.page);
  await card.getByRole("button", { name: a.t("Heart", "送心") }).click();
  await expect.poll(() => bonds(a.page), { message: "A keeps the moment" }).not.toBe(before);
  await snap(a, J, "heart-sent");
  await snap(b, J, "heart-received");

  // a spar with B's pet: played at once from both pets' brains, a friendly match that pays nothing
  for (let i = 0; i < 20 && !(await card.isVisible()); i++) {
    await tapVisitor(a.page, spotFor(idB), { nth: i });
    await a.page.waitForTimeout(400);
  }
  await card.getByRole("button", { name: a.t("Spar", "切磋") }).click();
  const result = a.page.locator(".sp-result");
  await result.waitFor({ timeout: 90_000 });
  await expect(result).toContainText(a.t("A friendly match with a friend's pet", "和朋友的友谊赛"));
  await snap(a, J, "friendly-spar", true);
  for (let i = 0; i < 3 && (await a.page.locator(".sheet").count()); i++) await a.page.keyboard.press("Escape");

  // family: refused while both are babies, with the reason
  for (let i = 0; i < 20 && !(await card.isVisible()); i++) {
    await tapVisitor(a.page, spotFor(idB), { nth: i });
    await a.page.waitForTimeout(400);
  }
  await card.getByRole("button", { name: a.t("Family", "家人") }).click();
  await expect(a.page.locator(".world-toast"), "the reason is said").toBeVisible();
  expect((await a.page.locator(".world-toast").innerText()).length, "a reason, in words").toBeGreaterThan(10);
  await snap(a, J, "family-refused");

  // a letter from A to B, and a reply
  await letters(a.page);
  const write = a.page.locator(".pl-write");
  await expect(write.locator("select")).toContainText("Lulu", { timeout: 60_000 });
  await write.locator("textarea").fill("Thank you for visiting. Come again soon!");
  await write.locator("button[type=submit], .btn.primary").first().click();
  await expect(write.locator(".pl-ok")).toBeVisible({ timeout: 60_000 });
  await b.page.goto(`${b.web}/play.html`);
  await b.page.locator(".stage").waitFor();
  await letters(b.page);
  await expect(b.page.locator(".pl-letter.is-in").first()).toContainText("Thank you for visiting", { timeout: 90_000 });
  await snap(b, J, "letter-in");
  const reply = b.page.locator(".pl-write");
  await reply.locator("textarea").fill("谢谢你的心！下次来我家玩。");
  await reply.locator("button[type=submit], .btn.primary").first().click();
  await expect(a.page.locator(".pl-letter.is-in").first()).toContainText("下次来我家玩", { timeout: 90_000 });
  await snap(a, J, "letter-thread", true);
});
