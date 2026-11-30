/**
 * Journey 15, the three mini-games, in every look, played by watching the screen as a player does.
 * - Follow the Pattern: the lights are watched and repeated to the end (a win, eight long), then a game lost on its
 *   first press; each shows its stars and its line.
 * - Catch the Treats: twenty seconds with the arrow keys, moving under whatever falls nearest; the score is shown.
 * - The hiding game: the place it hides in is watched through the mix and picked, every round.
 * - Leaving a game half-way (Escape) comes back to the list with nothing counted.
 * Each finished game is a play act: Happy rises.
 */
import { type Page } from "@playwright/test";
import { expect, hatch } from "../fixtures";
import { inEveryLook, snap } from "./play";

const J = "15-games";

const open = async (page: Page, name: RegExp | number) => {
  if (!(await page.locator(".game-list").count())) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    await page.locator(".act[data-hint=play]").click();
  }
  const card =
    typeof name === "number" ? page.locator(".game-card").nth(name) : page.locator(".game-card", { hasText: name });
  await card.click();
  await page.locator(".game").waitFor();
};
const happy = (page: Page) =>
  page
    .locator(".meters [role=meter]")
    .nth(1)
    .evaluate((m) => Number(m.getAttribute("aria-valuenow")));

/** Records every pad as it lights, from before the game opens, so no light of a showing is missed. */
const record = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { lit: number[] };
    w.lit = [];
    new MutationObserver((ms) => {
      for (const m of ms) {
        const el = m.target as HTMLElement;
        if (el.matches(".pads .pad") && el.classList.contains("lit") && !(m.oldValue ?? "").includes("lit"))
          w.lit.push([...document.querySelectorAll(".pads .pad")].indexOf(el));
      }
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["class"], attributeOldValue: true });
  });
/** Waits for the player's turn and returns the showing just seen, clearing it for the next. */
async function watch(page: Page): Promise<number[]> {
  await page.locator(".pads .pad").first().waitFor();
  await expect(page.locator(".pads .pad").first()).toBeEnabled({ timeout: 30_000 });
  return page.evaluate(() => {
    const w = window as unknown as { lit: number[] };
    const seen = w.lit;
    w.lit = [];
    return seen;
  });
}

inEveryLook("journey 15: the mini-games, won, lost and left", (look) => async ({ player }) => {
  const p = await player(look);
  const { page } = p;
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");
  const start = await happy(page);

  // Follow the Pattern, to the end
  await record(page);
  await open(page, /Follow the Pattern|跟着节奏/);
  await snap(p, J, "pattern-watch");
  for (let round = 0; round < 8 && (await page.locator(".pads").count()); round++) {
    const seq = await watch(page);
    for (const k of seq) await page.locator(".pads .pad").nth(k).click();
    // the player's own presses light the pads too: what they lit is not the next showing
    await page.waitForTimeout(150);
    await page.evaluate(() => ((window as unknown as { lit: number[] }).lit = []));
  }
  await expect(page.locator(".game-result")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".game-result .stars"), "a full pattern earns three stars").toHaveAttribute(
    "aria-label",
    "3/3",
  );
  await snap(p, J, "pattern-won");

  // and lost on the first press
  await page.evaluate(() => ((window as unknown as { lit: number[] }).lit = []));
  await open(page, /Follow the Pattern|跟着节奏/);
  const first = (await watch(page))[0]!;
  await page
    .locator(".pads .pad")
    .nth((first + 1) % (await page.locator(".pads .pad").count()))
    .click();
  await expect(page.locator(".game-result")).toBeVisible();
  await snap(p, J, "pattern-lost");

  // Catch the Treats: twenty seconds under the nearest treat
  await open(page, /Catch the Treats|接零食/);
  const until = Date.now() + 22_000;
  while (Date.now() < until && (await page.locator(".catch-area").count())) {
    const aim = await page.evaluate(() => {
      const c = document.querySelector(".catcher")?.getBoundingClientRect();
      const drops = [...document.querySelectorAll(".drop")].map((d) => d.getBoundingClientRect());
      if (!c || !drops.length) return 0;
      const low = drops.sort((a, b) => b.bottom - a.bottom)[0]!;
      const dx = low.left + low.width / 2 - (c.left + c.width / 2);
      return Math.abs(dx) < 8 ? 0 : Math.sign(dx);
    });
    if (aim) await page.keyboard.press(aim < 0 ? "ArrowLeft" : "ArrowRight");
    else await page.waitForTimeout(40);
  }
  await expect(page.locator(".game-result")).toBeVisible({ timeout: 10_000 });
  await snap(p, J, "catch-done");

  // the hiding game: watch where it hides, pick it each round
  // the third game changes with the season; it is always the third card. The pet hides in one cup the whole game
  // (Games.tsx: \`hidden\` is chosen once) and each cup is one element that only moves, so the cup seen holding it at
  // the first peek is the one to pick every round; the peek is recorded as it happens, from before the game opens
  await page.evaluate(() => {
    const w = window as unknown as { seen: number };
    w.seen = -1;
    new MutationObserver(() => {
      const pets = [...document.querySelectorAll(".spot .spot-pet")] as HTMLElement[];
      const i = pets.findIndex((s) => s.style.opacity === "1");
      if (i !== -1 && w.seen === -1) w.seen = i;
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["style"] });
  });
  await open(page, 2);
  // an object, not the index: waitForFunction waits for a truthy answer, and the first cup is 0
  const where = await page.waitForFunction(
    () => {
      const seen = (window as unknown as { seen: number }).seen;
      return seen === -1 ? null : { cup: seen };
    },
    undefined,
    { timeout: 30_000 },
  );
  const { cup } = (await where.jsonValue()) as { cup: number };
  for (let round = 0; round < 3 && (await page.locator(".seek-area").count()); round++) {
    await expect(page.locator(".spot").nth(cup)).toBeEnabled({ timeout: 30_000 });
    await page.locator(".spot").nth(cup).click();
    await page.waitForTimeout(1500);
  }
  await expect(page.locator(".game-result")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".game-result .stars"), "found every time").toHaveAttribute("aria-label", "3/3");
  await snap(p, J, "seek-won");

  // left half-way: back to the list, nothing counted
  await open(page, /Follow the Pattern|跟着节奏/);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  await expect(page.locator(".game")).toHaveCount(0);

  expect(await happy(page), "playing made it happier").toBeGreaterThan(start);
});
