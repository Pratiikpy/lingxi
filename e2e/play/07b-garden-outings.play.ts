/**
 * Journey 7, part B, in every look: the garden, a walk, a trip, and the quest book. Time is moved the way the game
 * reads it (its server's clock, game/clock.ts), never by editing what the game saved about the thing under test.
 *
 * - Garden: a new player has no seeds, and the bag says the market sells them. Buying seeds is played in journey 8
 *   (the market); here a gift of seeds is put in the bag, then a crop is planted, grows over its hours, and is
 *   harvested into the bag.
 * - Walk (a computer, no step sensor): started from the map, counted by minutes, said so, and its summary kept when it
 *   is over twenty minutes later.
 * - Trip: the seaside chosen, the pet away, "back in" shown; two hours later "Welcome it home", its finds in the bag.
 * - Quests: the book opens from home and lists the day's quests.
 */
import { type Page } from "@playwright/test";
import { CROPS, GARDEN_ROOM } from "../../packages/world/src/garden";
import { DESTINATIONS } from "../../packages/world/src/outings";
import { dismiss, expect, hatch, sheet } from "../fixtures";
import { bagOf } from "../helpers/browser";
import { inEveryLook, snap } from "./play";

const J = "07b-garden-outings";
const MIN = 60_000;

/** Time passes by `ms`: the game's server answers later than now, and the page is opened again. */
let later = 0;
async function wait(page: Page, ms: number): Promise<void> {
  later += ms;
  await page.unroute("**/api/time").catch(() => {});
  await page.route("**/api/time", (r) => r.fulfill({ json: { now: Date.now() + later } }));
  await page.reload();
  await page.locator(".stage").waitFor({ timeout: 120_000 });
  await page.waitForTimeout(900);
  await dismiss(page);
}
const count = async (page: Page, item: number) => (await bagOf(page))[String(item)] ?? 0;

inEveryLook("journey 7b: garden, walk, trip and quests", (look) => async ({ player }) => {
  const p = await player(look);
  const { page } = p;
  later = 0;
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");

  // the garden is tended where it grows: the pet stands in the garden's room (walking the map is journey 7a)
  await page.evaluate((room) => {
    const w = JSON.parse(localStorage.getItem("lingxi.world.v1")!) as { room: number; visited: number[] };
    w.room = room;
    if (!w.visited.includes(room)) w.visited = [...w.visited, room];
    localStorage.setItem("lingxi.world.v1", JSON.stringify(w));
  }, GARDEN_ROOM);
  await page.reload();
  await page.locator(".stage").waitFor();
  await dismiss(page);

  // the garden: no seeds yet, and where to get them
  await sheet(page, "bag");
  const garden = page.locator(".garden");
  await garden.scrollIntoViewIfNeeded();
  await expect(garden).toContainText(p.t("The market sells them", "集市有卖"));
  await snap(p, J, "garden-no-seeds");
  await page.keyboard.press("Escape");

  // a gift of the quickest seed, then planted
  const crop = CROPS.find((c) => c.id === "clover")!;
  await page.evaluate((seed) => {
    const w = JSON.parse(localStorage.getItem("lingxi.world.v1")!) as { bag: Record<number, number> };
    w.bag[seed] = (w.bag[seed] ?? 0) + 1;
    localStorage.setItem("lingxi.world.v1", JSON.stringify(w));
  }, crop.seed);
  await page.reload();
  await page.locator(".stage").waitFor();
  await dismiss(page);
  await sheet(page, "bag");
  await garden.scrollIntoViewIfNeeded();
  await garden
    .getByRole("button", { name: p.t("Plant", "种下") })
    .first()
    .click();
  await page.locator(".garden-seed").first().click();
  await expect.poll(() => count(page, crop.seed), { message: "the seed went into the soil" }).toBe(0);
  await snap(p, J, "planted");
  await page.keyboard.press("Escape");

  // its hours pass, and it is harvested into the bag
  await wait(page, crop.hours * 60 * MIN + MIN);
  await sheet(page, "bag");
  await garden.scrollIntoViewIfNeeded();
  const before = await count(page, crop.yields);
  await garden
    .getByRole("button", { name: p.t("Harvest", "收获") })
    .first()
    .click();
  await expect
    .poll(() => count(page, crop.yields), { message: "the harvest is in the bag" })
    .toBe(before + crop.amount);
  await snap(p, J, "harvested");
  await page.keyboard.press("Escape");

  // a walk, on a computer counted by minutes
  await sheet(page, "map");
  await expect(page.locator(".outing-card").first()).toContainText(
    p.t("on a computer, each minute counts as 100 steps", "用电脑时，每分钟算 100 步"),
  );
  await page.getByRole("button", { name: p.t("Start walking", "出发散步") }).click();
  await expect(page.locator(".outing-steps")).toContainText(p.t("from minutes", "按分钟算"), { timeout: 30_000 });
  await snap(p, J, "walking");
  await page.keyboard.press("Escape");
  await wait(page, 21 * MIN);
  await sheet(page, "map");
  await expect(page.locator(".outing-done")).toBeVisible({ timeout: 30_000 });
  await snap(p, J, "walk-done");
  await page.keyboard.press("Escape");

  // a walk tires it: a tired pet can neither walk nor travel (the map says so), so it sleeps first, as a player lets it
  await sheet(page, "map");
  const tired = await page.getByRole("button", { name: p.t("Too tired to walk", "太累了，走不动") }).count();
  await page.keyboard.press("Escape");
  if (tired) {
    await snap(p, J, "too-tired");
    await page.locator(".act[data-hint=sleep]").click();
    // an hour at a time, as a player checking in: it sleeps until rested, and is woken once it is (Outings.tsx: a pet
    // is too tired asleep or under 150 energy)
    const state = () =>
      page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem("lingxi.pets.v2")!) as {
          pets: Array<{ asleep?: boolean; meters: { energy: number } }>;
          active?: number;
        };
        const pet = s.pets[s.active ?? 0]!;
        return { asleep: !!pet.asleep, energy: pet.meters.energy / 60 };
      });
    for (let h = 0; h < 16; h++) {
      await wait(page, 60 * MIN);
      const now = await state();
      if (now.energy >= 300 && now.asleep) await page.locator(".act[data-hint=sleep]").click();
      if (now.energy >= 300) break;
    }
    expect((await state()).asleep, "awake again").toBe(false);
  }

  // a trip to the seaside: away, then home with its finds
  const sea = DESTINATIONS.find((d) => d.id === "seaside")!;
  await wait(page, 30 * MIN);
  // at night a tired pet goes back to sleep by itself: a player wakes it before choosing a trip
  if ((await page.locator(".act[data-hint=sleep]").innerText()).match(/Wake|叫醒/))
    await page.locator(".act[data-hint=sleep]").click();
  await sheet(page, "map");
  const bagBefore = Object.values(await bagOf(page)).reduce((a, b) => a + b, 0);
  await page.locator(".outing-place", { hasText: sea.name[look.lang] }).click();
  await expect(page.locator(".outing-card.is-away")).toContainText(p.t("Back in", "后回来"));
  await snap(p, J, "away");
  await page.keyboard.press("Escape");
  await wait(page, sea.hours * 60 * MIN + MIN);
  await sheet(page, "map");
  await page.getByRole("button", { name: p.t("Welcome", "欢迎") }).click();
  await expect
    .poll(async () => Object.values(await bagOf(page)).reduce((a, b) => a + b, 0), { message: "the trip's finds" })
    .toBeGreaterThan(bagBefore);
  await expect(page.locator(".outing-postcard")).toBeVisible();
  await snap(p, J, "trip-home");
  await page.keyboard.press("Escape");

  // the quest book, opened from home's "Today" card
  await page.keyboard.press("Escape");
  await page.locator(".tcard-errands").click();
  await page.locator(".sheet").waitFor();
  await page.waitForTimeout(600);
  await expect(page.locator(".sheet .qc-head").first(), "the book lists quests").toBeVisible();
  await snap(p, J, "quests", true);
});
