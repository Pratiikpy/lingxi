/**
 * Row V: what the village journeys share. The server's village clock is moved through the harness's clock file (a
 * local node's only), and a pet is put on the clearing, room 49, by its save, as journey 7a moves between rooms.
 */
import { writeFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { Run } from "../harness/run";

/** Moves the server's village clock to `at`. */
export function serverTime(run: Run, at: number): void {
  writeFileSync(run.village.clockFile, String(at - Date.now()));
}

/** The pet stands on the clearing (room 49): the save says so, and the game is opened again. */
export async function onTheGreen(page: Page, dismiss?: (page: Page) => Promise<void>): Promise<void> {
  await page.evaluate(() => {
    const w = JSON.parse(localStorage.getItem("lingxi.world.v1")!) as { room: number; visited: number[] };
    w.room = 49;
    if (!w.visited.includes(49)) w.visited = [...w.visited, 49];
    localStorage.setItem("lingxi.world.v1", JSON.stringify(w));
  });
  await page.reload();
  await page.locator(".stage").waitFor({ timeout: 60_000 });
  if (dismiss) await dismiss(page);
}

/** Opens the village board from the green's action. */
export async function openBoard(page: Page): Promise<void> {
  await page
    .getByRole("button", { name: /Village board|村子的公告板/ })
    .first()
    .click();
  await page.locator(".village-week").waitFor({ timeout: 30_000 });
}
