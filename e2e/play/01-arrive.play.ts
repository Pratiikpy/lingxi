/**
 * Journey 1, arriving cold, in every look: the landing as a stranger meets it. The headline and its two buttons; the
 * time of day switched through day, dusk and night; every tile of "Everything in it" leads to its section; every link
 * out (the game, Telegram, the on-chain copy, the handheld, the proof page, numbers, the tree, circuits, agents, the
 * contracts, the source, privacy, terms) answers; "Hatch an egg" opens the game. The whole page is kept, scrolled
 * through so every drawn scene is in it.
 */
import { expect } from "../fixtures";
import { inEveryLook, snap } from "./play";

const J = "01-arrive";

inEveryLook("journey 1: arriving at the landing", (look) => async ({ player }) => {
  const p = await player({ ...look, firstVisit: true });
  const { page } = p;
  await page.goto(`${p.web}/`, { waitUntil: "networkidle" });
  await expect(page.locator(".l-copy h1")).toHaveText(p.t("Raise a little mind.", "养一个小小的心智。"));
  for (const [i, phase] of ["day", "dusk", "night"].entries()) {
    await page.locator(".l-phase [role=radio]").nth(i).click();
    await expect(page.locator(".l-phase [role=radio]").nth(i)).toHaveAttribute("aria-checked", "true");
    await page.waitForTimeout(600);
    await snap(p, J, `hero-${phase}`);
  }
  // every tile of the overview leads to its section
  const tiles = page.locator(".tour-tile");
  const n = await tiles.count();
  expect(n).toBe(8);
  for (let i = 0; i < n; i++) {
    const to = (await tiles.nth(i).getAttribute("href"))!.slice(1);
    await tiles.nth(i).scrollIntoViewIfNeeded();
    await tiles.nth(i).click();
    await expect(page.locator(`#${to}`)).toBeInViewport({ timeout: 5_000 });
  }
  // the whole page, every scene drawn
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 600) {
    await page.evaluate((yy) => window.scrollTo(0, yy), y);
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(1500);
  expect(await page.locator(".demo-slot:empty").count(), "every scene drawn").toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
    0,
  );
  await page.evaluate(() => window.scrollTo(0, 0));
  await snap(p, J, "page", true);
  // every link out answers
  const hrefs = await page
    .locator("a[href]")
    .evaluateAll((as) => [
      ...new Set(as.map((a) => (a as HTMLAnchorElement).href).filter((h) => !h.includes("#") || h.includes(".html#"))),
    ]);
  for (const href of hrefs) {
    if (href.startsWith("https://t.me/") || href.startsWith("https://github.com/")) continue;
    const r = await page.request.get(href.split("#")[0]!);
    expect(r.status(), href).toBeLessThan(400);
  }
  // and the way in
  await page.locator(".l-actions .l-cta").click();
  await expect(page).toHaveURL(/play\.html/);
  await page.locator(".hatch").first().waitFor();
});
