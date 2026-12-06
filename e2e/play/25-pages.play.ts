/**
 * Journey 25, the pages around the game, in every look: each page a stranger can reach (the proof page, numbers, the
 * family tree, circuits, agents, the handheld, privacy, terms, and the page for a path that does not exist) opened
 * and kept whole for reading. Each must say what it is in its own heading, show no raw keys or untranslated words in
 * the other language's place, scroll only downwards, break no image, and log no error.
 */
import { en } from "../../apps/web/src/i18n/strings.en";
import { type Opened, expect } from "../fixtures";

/** The game's own string keys that hold a dot ("chain.save"): one shown as text is a missing translation. */
const KEYS = Object.keys(en).filter((k) => k.includes("."));
import { inEveryLook, snap, test } from "./play";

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
  // S12: the founders' wall (plan 47 A3); on the run's own game, the wall before the eggs exist
  "founders.html",
  "no-such-page",
] as const;

/** Opens `path` and holds it to the journey's bar: a heading, no raw keys, Chinese in Chinese, no sideways scroll, every image drawn, no console error. */
async function read(p: Opened, path: string, picture: string): Promise<void> {
  const { page } = p;
  const errors: string[] = [];
  const onError = (e: Error) => errors.push(String(e));
  const onConsole = (m: import("@playwright/test").ConsoleMessage) => m.type() === "error" && errors.push(m.text());
  page.on("pageerror", onError);
  page.on("console", onConsole);
  await page.goto(`${p.web}/${path}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  const name = path.replace(/\.html.*$/, "");
  // it says what it is
  await expect(page.locator("h1").first(), `${name} has a heading`).toBeVisible();
  // nothing left untranslated or as a raw key
  const text = await page.locator("body").innerText();
  const raw = KEYS.filter((k) => text.split(/[^\w.]+/).includes(k));
  expect(raw, `${name}: no raw string keys`).toEqual([]);
  if (p.look.lang === "zh") expect(text.match(/[一-鿿]/g)?.length ?? 0, `${name} reads in Chinese`).toBeGreaterThan(20);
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
  page.off("pageerror", onError);
  page.off("console", onConsole);
  await snap(p, J, picture, true);
}

inEveryLook("journey 25: every page around the game, read", (look) => async ({ player }) => {
  const p = await player({ ...look, firstVisit: true });
  for (const path of PAGES) await read(p, path, path.replace(/\.html$/, ""));
});

/**
 * Plan 47's pages with the founder eggs, the season pass and the keepsakes on the fork and a founder made
 * (helpers/plan47.ts; Half B S12, S05b): the landing's founder card and where it leads, the founders' wall with founder
 * #1, the proof page and the family tree at that founder (each saying its number), and the numbers page's sections for
 * the eggs, the passes and the keepsakes.
 */
inEveryLook("journey 25: plan 47's pages, with a founder made", (look) => async ({ player, plan47 }) => {
  // the fork only: it needs a founder made, which costs gas
  test.skip(!!process.env.LINGXI_PLAY_SITE, "the fork only: a founder is made");
  const p = await player({ ...look, firstVisit: true, web: plan47.game });
  const { page } = p;
  const pet = plan47.founderPet;
  await read(p, "index.html", "p47-landing");
  const card = page.locator("a.l-founder");
  await expect(card, "the landing's founder card").toBeVisible();
  expect((await page.request.get(new URL((await card.getAttribute("href"))!, page.url()).href)).status()).toBe(200);
  await read(p, "founders.html", "p47-founders");
  await expect(page.locator(".fw-card"), "the wall lists founder #1").toHaveCount(1);
  await expect(page.locator(".fw-card").first()).toContainText("#1");
  await read(p, `verify.html#${pet}`, "p47-proof");
  await expect(page.getByTestId("founder-number")).toContainText(p.t("Founder #1 / 419", "创始 #1 / 419"), {
    timeout: 120_000,
  });
  await snap(p, J, "p47-proof-founder", true);
  // S05b: the tree at a founder says its number, and leads to the wall
  await read(p, `tree.html#${pet}`, "p47-tree");
  await expect(page.locator(".tl-founder").first()).toContainText(p.t("Founder #1", "创始 #1"), { timeout: 60_000 });
  await snap(p, J, "p47-tree-founder", true);
  await read(p, "numbers.html", "p47-numbers");
  const body = await page.locator("body").innerText();
  for (const title of [p.t("Founder eggs", "创始蛋"), p.t("Season passes and keepsakes", "季票和成长纪念")])
    expect(body, `the numbers page has "${title}"`).toContain(title);
});
