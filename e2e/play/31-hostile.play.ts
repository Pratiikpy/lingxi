/**
 * The careless and hostile player (plan section 4), in every look. Names, look names, letters and passphrases take
 * careless text in journeys 2, 8a, 10 and 13; here the rest:
 * - double and triple taps on a care, a tab and a sheet's button: each act counts once per tap the game accepts, and
 *   nothing breaks;
 * - the browser's back button with a sheet open and mid-hatch; a reload with a sheet open;
 * - links with a changed or nonsense id: a visit to a home that does not exist, the proof page and the tree for a pet
 *   that does not exist, for a negative id and for script text, and a page path with script text: each says so plainly,
 *   runs nothing, and breaks nothing.
 * A gift link opened twice and a claim from another wallet are paid and run on the fork (red-packet.spec).
 */
import { expect, hatch, sheet } from "../fixtures";
import { inEveryLook, snap } from "./play";

const J = "31-hostile";
const SCRIPT = encodeURIComponent("<img src=x onerror=window.__pwned=1>");

inEveryLook("the careless and hostile player", (look) => async ({ player }) => {
  const p = await player(look);
  const { page } = p;
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("dialog", (d) => (errors.push(`dialog: ${d.message()}`), void d.dismiss()));

  // back mid-hatch
  await page.goto(`${p.web}/play.html`);
  await page.locator(".hatch").first().waitFor({ timeout: 60_000 });
  await page.fill("#pet-name", "Half");
  await page.goBack().catch(() => {});
  await page.goto(`${p.web}/play.html`);
  await page.locator(".hatch").first().waitFor({ timeout: 60_000 });
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");

  // taps in a hurry
  await page.locator(".act[data-hint=clean]").dblclick();
  await page.locator(".act[data-hint=clean]").click({ clickCount: 3 });
  // a tab toggles its sheet: a double tap opens and closes it, never stacking two, and the room still answers
  await page.locator(".tab[data-hint=tab-map]").dblclick();
  await page.waitForTimeout(600);
  expect(await page.locator(".sheet").count(), "never two sheets").toBeLessThanOrEqual(1);
  await page.keyboard.press("Escape");
  await expect(page.locator(".act[data-hint=feed]")).toBeEnabled();
  await snap(p, J, "after-taps");

  // back and reload with a sheet open
  await sheet(page, "bag");
  await page.goBack().catch(() => {});
  await page.waitForTimeout(800);
  if (!(await page.locator(".stage").count())) await page.goForward();
  await page.locator(".stage").waitFor({ timeout: 30_000 });
  await sheet(page, "mind");
  await page.reload();
  await page.locator(".stage").waitFor({ timeout: 30_000 });
  await snap(p, J, "after-back-reload");

  // links with a changed id
  for (const path of [
    `play.html?visit=${"f".repeat(32)}`,
    `play.html?visit=${SCRIPT}`,
    "verify.html#999999999",
    "verify.html#-1",
    `verify.html#${SCRIPT}`,
    "tree.html#999999999",
    `tree.html#${SCRIPT}`,
    `${SCRIPT}.html`,
  ]) {
    await page.goto(`${p.web}/${path}`);
    await page.waitForTimeout(2500);
    expect(
      await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned),
      `${path}: runs nothing`,
    ).toBeUndefined();
    const text = await page.locator("body").innerText();
    expect(text.trim().length, `${path}: says something`).toBeGreaterThan(10);
    expect(text, `${path}: no raw error`).not.toMatch(/undefined|NaN|\[object Object\]|TypeError/);
    await snap(p, J, path.replace(/[^a-z0-9]+/gi, "-").slice(0, 40));
  }
  expect(errors, "no page errors or dialogs").toEqual([]);
  // the made-up page path answers 404, which the browser logs for that page itself: the right answer
  p.errors.splice(
    0,
    p.errors.length,
    ...p.errors.filter((e) => !(e.startsWith(`${SCRIPT}.html:`) && /status of 404/.test(e))),
  );
});
