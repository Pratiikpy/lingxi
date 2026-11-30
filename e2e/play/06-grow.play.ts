/**
 * Journey 6, growing up, in every look. The pet is cared for, then its owner is away: its birth is moved back by whole
 * days in the save, which is how a returning player's game sees the time it was gone, and the game lives those days on
 * load (beats while away, needs falling, what it did alone). Day 2 is a child, day 4 a teen, day 8 an adult whose form
 * follows how it was raised. Each return is timed: a player waits for the room after days away.
 */
import { type Page } from "@playwright/test";
import { stageOf } from "../../packages/game/src/pet";
import { dismiss, expect, hatch, savedPet, sheet } from "../fixtures";
import { test } from "./play";
import { inEveryLook, snap } from "./play";

const J = "06-grow";
const DAY = 86_400_000;

/**
 * The owner comes back `days` later. The game takes its time from its server (game/clock.ts), so the server's answer is
 * moved on: every part of the game reads that one clock, so the pet's age, its needs, its days alone and the day's
 * dailies all move as they would for a player away that long. The save is not touched. Returns the wait for the room.
 */
let later = 0;
async function away(page: Page, days: number): Promise<number> {
  later += days * DAY;
  await page.unroute("**/api/time").catch(() => {});
  await page.route("**/api/time", (r) => r.fulfill({ json: { now: Date.now() + later } }));
  const t = Date.now();
  await page.reload();
  await page.locator(".stage").waitFor({ timeout: 120_000 });
  return Date.now() - t;
}
const meters = (page: Page) =>
  page.locator(".meters [role=meter]").evaluateAll((ms) => ms.map((m) => Number(m.getAttribute("aria-valuenow"))));

const care = async (page: Page) => {
  for (const id of ["feed", "clean"]) {
    const b = page.locator(`.act[data-hint=${id}]`);
    if (await b.isEnabled()) {
      await b.click();
      if (id === "feed") {
        // the bag opens; a player waits for its food before choosing
        const food = page.locator(".sheet").getByRole("button", { name: /^(Feed|喂食)[:：]/ });
        await food.first().waitFor({ timeout: 10_000 });
        await food.first().click();
      }
      // the bag closes before the next act, as a player waits for it
      for (let i = 0; i < 3 && (await page.locator(".sheet").count()); i++) {
        await page.keyboard.press("Escape");
        await page.waitForTimeout(500);
      }
      await expect(page.locator(".scrim")).toHaveCount(0, { timeout: 5_000 });
      await page.waitForTimeout(400);
    }
  }
};

inEveryLook("journey 6: growing up across days away", (look) => async ({ player }) => {
  const p = await player(look);
  const { page } = p;
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");
  await care(page);
  await snap(p, J, "day1");
  const header = page.locator(".who-title, .who");
  await expect(header.first()).toContainText(p.t("day 1", "第 1 天"));

  later = 0;
  const waits: number[] = [];
  for (const [days, day, stage] of [
    [1, 2, p.t("child", "幼年")],
    [2, 4, p.t("teen", "少年")],
    [4, 8, p.t("adult", "成年")],
  ] as const) {
    const before = await meters(page);
    waits.push(await away(page, days));
    await page.waitForTimeout(1200);
    // a pet left alone for days comes back hungrier: its needs fell while it was away
    const after = await meters(page);
    expect(after[0], `Full fell over ${days} day(s) away (${before[0]} then ${after[0]})`).toBeLessThan(before[0]!);
    await snap(p, J, `back-day${day}`);
    await dismiss(page);
    // the header names its stage and its day ("child · day 2"). Time with a need at zero does not count toward growing
    // up (G5), so a pet left alone for days may be a stage behind: the stage expected is the game's own rule on the save
    const saved = (await savedPet(page)) as { bornAt: number; stalledBeats?: number };
    const want = stageOf(saved, Date.now() + later);
    const STAGE = {
      baby: p.t("baby", "宝宝"),
      child: p.t("child", "幼年"),
      teen: p.t("teen", "少年"),
      adult: p.t("adult", "成年"),
      elder: p.t("elder", "长者"),
    };
    await expect(page.locator("header").first(), `a ${want} on day ${day} (${stage} if never neglected)`).toContainText(
      STAGE[want],
    );
    test
      .info()
      .annotations.push({ type: `day ${day}`, description: `${want}, stalled ${saved.stalledBeats ?? 0} beats` });
    await expect(page.locator("header").first(), `day ${day}`).toContainText(String(day));
    await sheet(page, "me");
    await expect(page.locator(".sheet"), `together ${day} days`).toContainText(String(day));
    await snap(p, J, `me-day${day}`, true);
    await page.keyboard.press("Escape");
    await expect(page.locator(".scrim"), "the Pet tab closes").toHaveCount(0, { timeout: 5_000 });
    const low = await meters(page);
    await care(page);
    // back with it: care lifts what fell while it was away
    await expect.poll(async () => (await meters(page))[0]!, { message: "fed, Full rises" }).toBeGreaterThan(low[0]!);
  }
  const pet = (await savedPet(page)) as { bornAt: number; beat: number };
  expect(Date.now() + later - pet.bornAt, "seven days and more since it hatched").toBeGreaterThan(7 * DAY);
  // the game lived every day it was away: its beats count the time since it hatched
  expect(pet.beat, "beats while away").toBeGreaterThan(0);
  // a player comes back to the room within a few seconds, however long they were gone
  for (const w of waits) expect(w, `back in ${w} ms`).toBeLessThan(15_000);
  test.info().annotations.push({ type: "waits", description: waits.join(", ") });
});
