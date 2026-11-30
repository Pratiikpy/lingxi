/**
 * Journey 7, part A, the world: the map read and walked from home to the next room by its own buttons; then every one of
 * the seventy rooms shown as the pet stands in it (its day picture and its name), each kept for reading; looking around
 * where there is something to find, and the find in the bag; and each of the nine residents met in their own room and
 * spoken to. Played in full once; every look keeps its screens.
 */
import { type Page } from "@playwright/test";
import { CHARACTERS, ROOMS } from "../../packages/world/src";
import { dismiss, expect, hatch, sheet } from "../fixtures";
import { bagOf } from "../helpers/browser";
import { inEveryLook, snap } from "./play";

const J = "07a-world";

/** The pet stands in room `index`: the save says so (and that it has been there), and the game is opened again. */
async function standIn(page: Page, index: number): Promise<void> {
  await page.evaluate((i) => {
    const w = JSON.parse(localStorage.getItem("lingxi.world.v1")!) as { room: number; visited: number[] };
    w.room = i;
    if (!w.visited.includes(i)) w.visited = [...w.visited, i];
    localStorage.setItem("lingxi.world.v1", JSON.stringify(w));
  }, index);
  await page.reload();
  await page.locator(".stage").waitFor({ timeout: 60_000 });
  await page.waitForTimeout(700);
  await dismiss(page);
}
const roomNow = (page: Page) =>
  page.evaluate(() => (JSON.parse(localStorage.getItem("lingxi.world.v1")!) as { room: number }).room);

inEveryLook("journey 7a: the map, all seventy rooms, looking around, every resident", (look) => async ({ player }) => {
  const p = await player(look);
  const { page } = p;
  const full = look.size === "desktop" && look.scheme === "light" && look.lang === "en";
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");

  // the map: where the pet is, and the rooms it can walk to
  await sheet(page, "map");
  await snap(p, J, "map", true);
  const near = page.locator(".map-grid button.tile.near");
  expect(await near.count(), "a room to walk to").toBeGreaterThan(0);
  const from = await roomNow(page);
  await near.first().click();
  await expect.poll(() => roomNow(page), { message: "the pet walked to the next room" }).not.toBe(from);
  await page.waitForTimeout(900);
  await snap(p, J, "walked");

  // every room, as the pet stands in it: the full play reads each; the other looks keep a sample
  const rooms = Object.values(ROOMS)
    .map((r) => r.index)
    .sort((a, b) => a - b);
  expect(rooms.length).toBe(70);
  for (const index of full ? rooms : rooms.filter((_, i) => i % 10 === 0)) {
    await standIn(page, index);
    const name = ROOMS[index]!.name[look.lang];
    await expect(page.locator(".room-pill"), `room ${index}'s name`).toContainText(name);
    await snap(p, J, `room-${String(index).padStart(3, "0")}`);
  }

  // looking around where there is something to find
  const findable = rooms.find((i) => (ROOMS[i]!.drops?.length ?? 0) > 0)!;
  await standIn(page, findable);
  const before = Object.values(await bagOf(page)).reduce((a, b) => a + b, 0);
  await page.getByRole("button", { name: p.t("Look around", "四处找找") }).click();
  await expect
    .poll(async () => Object.values(await bagOf(page)).reduce((a, b) => a + b, 0), { message: "a find in the bag" })
    .toBeGreaterThan(before);
  await page.waitForTimeout(700);
  await snap(p, J, "looked-around");

  // the residents, each in their own room, spoken to
  for (const c of full ? CHARACTERS : CHARACTERS.slice(0, 2)) {
    await standIn(page, c.room);
    const talk = page.getByRole("button", { name: p.t(`Talk to ${c.name.en}`, `和${c.name.zh}说话`) });
    await expect(talk, `${c.name.en} is home`).toBeVisible();
    await talk.click();
    await page.waitForTimeout(900);
    await snap(p, J, `talk-${c.id}`);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
  }
});
