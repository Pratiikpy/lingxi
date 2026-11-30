/**
 * Journey 25, the pages around the game, in every look: each page a stranger can reach (the proof page, numbers, the
 * family tree, circuits, agents, the handheld, privacy, terms, and the page for a path that does not exist) opened
 * and kept whole for reading. Each must say what it is in its own heading, show no raw keys or untranslated words in
 * the other language's place, scroll only downwards, break no image, and log no error.
 */
import { en } from "../../apps/web/src/i18n/strings.en";
import { expect } from "../fixtures";

/** The game's own string keys that hold a dot ("chain.save"): one shown as text is a missing translation. */
const KEYS = Object.keys(en).filter((k) => k.includes("."));
import { inEveryLook, snap } from "./play";

const J = "25-pages";
const PAGES = [
  "verify.html",
  "numbers.html",
  "tree.html",
  "circuits.html",
  "agents.html",
  "handheld.html",
  "privacy.html",
  "terms.html",
  "no-such-page",
] as const;

inEveryLook("journey 25: every page around the game, read", (look) => async ({ player }) => {
  const p = await player({ ...look, firstVisit: true });
  const { page } = p;
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  for (const path of PAGES) {
    errors.length = 0;
    await page.goto(`${p.web}/${path}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1200);
    const name = path.replace(/\.html$/, "");
    // it says what it is
    await expect(page.locator("h1").first(), `${name} has a heading`).toBeVisible();
    // nothing left untranslated or as a raw key
    const text = await page.locator("body").innerText();
    const raw = KEYS.filter((k) => text.split(/[^\w.]+/).includes(k));
    expect(raw, `${name}: no raw string keys`).toEqual([]);
    if (look.lang === "zh") expect(text.match(/[一-鿿]/g)?.length ?? 0, `${name} reads in Chinese`).toBeGreaterThan(20);
    // scrolls only down, and every image drew
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
      `${name}: no sideways scroll`,
    ).toBe(0);
    const broken = await page
      .locator("img")
      .evaluateAll(
        (is) => is.filter((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth === 0).length,
      );
    expect(broken, `${name}: every image drew`).toBe(0);
    // a path that does not exist answers 404, which the browser logs for the page itself: that one line is the
    // right answer, and anything else is not
    const own404 = (e: string) => path === "no-such-page" && /status of 404/.test(e);
    expect(
      errors.filter((e) => !own404(e)),
      `${name}: no console errors`,
    ).toEqual([]);
    if (path === "no-such-page") p.errors.splice(0, p.errors.length, ...p.errors.filter((e) => !own404(e)));
    await snap(p, J, name, true);
  }
});
