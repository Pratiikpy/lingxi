/**
 * The Pet tab's parts in every look: the visual pass for the screens whose paid and on-chain flows are played once in
 * full on the fork by their own specs (journeys 8b, 10b, 11, 20, 21, 23; see FINDINGS.md for the spec behind each):
 * Style (wardrobe, studio, fashion market), Shops (item shop, extras), Friends (friends, invite, pet-sitting, gifts,
 * red packets, adoption), Neighbours (neighbours, album), Badges, On X Layer (home, holders, note), Your game (save
 * file, Telegram, reminders, handheld). Each part is reached by its jump link, as a player would, kept whole, and
 * checked: it is in view after the jump, scrolls only down, breaks no image, and the page logs no error.
 */
import { expect, hatch, sheet } from "../fixtures";
import { inEveryLook, snap } from "./play";

const J = "20-pet-parts";

inEveryLook("the Pet tab's parts, each reached and read", (look) => async ({ player }) => {
  const p = await player(look);
  const { page } = p;
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");
  await sheet(page, "me");
  const jumps = page.locator(".me-parts-index .me-parts-jump");
  const n = await jumps.count();
  expect(n, "seven parts").toBe(7);
  for (let i = 0; i < n; i++) {
    const jump = jumps.nth(i);
    await jump.scrollIntoViewIfNeeded();
    const label = (await jump.innerText()).trim();
    await jump.click();
    await page.waitForTimeout(900);
    const part = page.locator(".me-part").nth(i);
    await expect(part.locator(".me-part-h"), `${label} is in view after its jump`).toBeInViewport();
    const broken = await part
      .locator("img")
      .evaluateAll(
        (is) => is.filter((x) => (x as HTMLImageElement).complete && !(x as HTMLImageElement).naturalWidth).length,
      );
    expect(broken, `${label}: every image drew`).toBe(0);
    await part.screenshot({ path: await snap(p, J, `part-${i + 1}`) });
    await part.locator(".me-part-back").click();
    await page.waitForTimeout(400);
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    "no sideways scroll",
  ).toBe(0);
  expect(errors, "no page errors").toEqual([]);
});
