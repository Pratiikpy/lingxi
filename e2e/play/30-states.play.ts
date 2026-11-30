/**
 * Every screen's states, in every look (plan section 3). Each of the game's tabs and the screens behind home is opened
 * while the game's server is: answering slowly (6 s on every call, the loading state); refusing (500 on every call,
 * the error state); unreachable (the whole network off, offline). Each must still open, say something plain where it
 * waits or fails, never show a raw error or a blank panel, and log nothing but the network's own refusals. The empty
 * state is a new player's game, kept on the first pass. Wallet refusals, wrong network and out of gas belong to the
 * paid specs on the fork.
 */
import { type Page } from "@playwright/test";
import { expect, hatch, sheet } from "../fixtures";
import { inEveryLook, snap } from "./play";

const J = "30-states";
const TABS = ["map", "bag", "mind", "spar", "me", "quests", "pets", "games", "mail", "collection"] as const;
const OPENERS: Partial<Record<(typeof TABS)[number], (page: Page) => Promise<void>>> = {
  quests: (page) => page.locator(".tcard-errands").click(),
  games: (page) => page.locator(".act[data-hint=play]").click(),
  mail: (page) => page.locator(".mail-btn").click(),
  collection: (page) => page.locator(".today-card button").nth(1).click(),
  pets: (page) => page.locator(".who-face-btn").click(),
};
const RAW = /undefined|NaN|\[object Object\]|TypeError|Failed to fetch|Unexpected token|Internal Server Error/;

async function open(page: Page, tab: (typeof TABS)[number]): Promise<void> {
  for (let i = 0; i < 3 && (await page.locator(".sheet").count()); i++) await page.keyboard.press("Escape");
  const opener = OPENERS[tab];
  if (opener) await opener(page);
  else await sheet(page, tab);
  await page.locator(".sheet").waitFor({ timeout: 20_000 });
  await page.waitForTimeout(800);
}

inEveryLook("every screen: empty, loading, error, offline", (look) => async ({ player }) => {
  const p = await player(look);
  const { page } = p;
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");

  for (const state of ["empty", "loading", "error", "offline"] as const) {
    if (state === "loading")
      await page.route("**/api/**", async (r) => (await new Promise((f) => setTimeout(f, 6_000)), r.continue()));
    if (state === "error") {
      await page.unroute("**/api/**");
      await page.route("**/api/**", (r) => r.fulfill({ status: 500, body: "boom" }));
    }
    if (state === "offline") {
      await page.unroute("**/api/**");
      await p.ctx.setOffline(true);
    }
    for (const tab of TABS) {
      await open(page, tab);
      const text = await page.locator(".sheet").innerText();
      expect(text.trim().length, `${tab} (${state}) is not blank`).toBeGreaterThan(10);
      expect(text, `${tab} (${state}) shows no raw error`).not.toMatch(RAW);
      await snap(p, J, `${state}-${tab}`, true);
    }
  }
  await p.ctx.setOffline(false);
  expect(errors, "no page errors in any state").toEqual([]);
  // the failures this test forced (the server's 500s, the network off) are logged by the browser itself; nothing else
  const forced = (e: string) => /status of 500|ERR_INTERNET_DISCONNECTED|ERR_FAILED/.test(e);
  p.errors.splice(0, p.errors.length, ...p.errors.filter((e) => !forced(e)));
});
