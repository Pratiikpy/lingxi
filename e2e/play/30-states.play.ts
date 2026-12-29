/**
 * Every screen's states, in every look (plan section 3). Each of the game's tabs and the screens behind home is opened
 * while the game's server is: answering slowly (6 s on every call, the loading state); refusing (500 on every call,
 * the error state); unreachable (the whole network off, offline). Each must still open, say something plain where it
 * waits or fails, never show a raw error or a blank panel, and log nothing but the network's own refusals. The empty
 * state is a new player's game, kept on the first pass. Wallet refusals, wrong network and out of gas belong to the
 * paid specs on the fork.
 */
import { type Page } from "@playwright/test";
import { dismiss, expect, hatch, sheet } from "../fixtures";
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

/**
 * The founder, season and keepsake screens in the same four states, on the fork with the founder eggs, the season pass and the
 * keepsakes deployed and a founder made (helpers/saleFork.ts): the egg screen's founder card, the season sheet and its
 * pass card, the courtyard, the Pet page's shops (the sale card and the pass card) and the 成长纪念 row of the device
 * that raised the founder, and the founders' wall. A page or a fresh egg screen is opened inside the state, so there
 * "unreachable" is every call to the server failing as a dropped network does (a page cannot be opened with the whole
 * network off); a screen inside the running game is opened with the network off, as above.
 */
const STATES = ["empty", "loading", "error", "offline"] as const;
type State = (typeof STATES)[number];

/**
 * Puts the server at `api` in `state` for every page of the player's browser. Only the server's own calls are held:
 * the game's dev server also serves the shared `packages/api` sources under a path with `/api/` in it, and a glob on
 * that path would hold the game's own code as well (a harness artefact a built site does not have).
 */
async function serverIs(
  ctx: import("@playwright/test").BrowserContext,
  api: string,
  state: State,
  wholeNetwork: boolean,
) {
  const server = (u: URL) => u.origin === new URL(api).origin && u.pathname.startsWith("/api/");
  // a new matcher each call, so the state before is taken off whole (the player's browser has no other routes)
  await ctx.unrouteAll({ behavior: "ignoreErrors" });
  await ctx.setOffline(false);
  if (state === "loading")
    await ctx.route(server, async (r) => (await new Promise((f) => setTimeout(f, 6_000)), r.continue()));
  if (state === "error") await ctx.route(server, (r) => r.fulfill({ status: 500, body: "boom" }));
  if (state === "offline") {
    if (wholeNetwork) await ctx.setOffline(true);
    else await ctx.route(server, (r) => r.abort("internetdisconnected"));
  }
}

async function plain(page: Page, scope: string, what: string): Promise<void> {
  const text = await page.locator(scope).first().innerText();
  expect(text.trim().length, `${what} is not blank`).toBeGreaterThan(10);
  expect(text, `${what} shows no raw error`).not.toMatch(RAW);
}

inEveryLook("the sale's screens: empty, loading, error, offline", (look) => async ({ player, saleFork }) => {
  const p = await player({ ...look, web: saleFork.game, init: saleFork.passWalletInit });
  const { page } = p;
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");
  const owner = await player({ ...look, web: saleFork.game, storageState: saleFork.owner });
  owner.page.on("pageerror", (e) => errors.push(String(e)));
  const fresh = await player({ ...look, web: saleFork.buyer });
  const api = saleFork.api!;
  fresh.page.on("pageerror", (e) => errors.push(String(e)));

  for (const state of STATES) {
    // the pages and the egg screen, opened inside the state
    await serverIs(fresh.ctx, api, state, false);
    await fresh.page.goto(`${fresh.web}/founders.html`);
    await fresh.page.locator("h1").first().waitFor();
    await fresh.page.waitForTimeout(state === "loading" ? 2_000 : 1_200);
    await plain(fresh.page, "body", `founders.html (${state})`);
    await snap(fresh, J, `p47-${state}-founders-page`, true);
    await fresh.page.goto(`${fresh.web}/play.html`);
    await fresh.page.locator(".hatch .founder-card").waitFor({ timeout: 60_000 });
    await fresh.page.waitForTimeout(1_500);
    await plain(fresh.page, ".hatch .founder-card", `the egg screen's founder card (${state})`);
    await snap(fresh, J, `p47-${state}-founder-card`, true);

    // inside the running game: the season sheet, the courtyard, the Pet page's shops
    await serverIs(p.ctx, api, state, true);
    for (let i = 0; i < 3 && (await page.locator(".sheet").count()); i++) await page.keyboard.press("Escape");
    await page.locator(".season-open").click();
    await page.locator(".sheet").waitFor({ timeout: 20_000 });
    await page.waitForTimeout(800);
    await plain(page, ".sheet", `the season sheet (${state})`);
    await snap(p, J, `p47-${state}-season-sheet`, true);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    const yard = page.locator(".room-act", { hasText: p.t("Courtyard", "小院") });
    await yard.waitFor({ timeout: 60_000 });
    await yard.click();
    await expect(page.locator(".room-name")).toContainText(p.t("Courtyard", "小院"));
    await page.waitForTimeout(800);
    await plain(page, "body", `the courtyard (${state})`);
    await snap(p, J, `p47-${state}-courtyard`);
    await page.locator(".room-act", { hasText: p.t("Back inside", "回屋里") }).click();
    await open(page, "me");
    await page.locator(".sheet .founder-card").scrollIntoViewIfNeeded();
    await plain(page, ".sheet .founder-card", `the Pet page's sale card (${state})`);
    await plain(page, ".sheet .pass-card", `the Pet page's pass card (${state})`);
    await snap(p, J, `p47-${state}-shops`, true);

    // the raiser's 成长纪念 row
    if (state === "empty") {
      await owner.page.goto(`${owner.web}/play.html`);
      await owner.page.locator(".stage").waitFor({ timeout: 120_000 });
      await owner.page.waitForTimeout(1_200);
      await dismiss(owner.page);
    }
    await serverIs(owner.ctx, api, state, true);
    await open(owner.page, "me");
    await owner.page.locator(".sheet .ks-row").scrollIntoViewIfNeeded();
    await owner.page.waitForTimeout(800);
    await plain(owner.page, ".sheet .ks-row", `the 成长纪念 row (${state})`);
    await snap(owner, J, `p47-${state}-keepsake-row`, true);
  }
  for (const x of [p, owner, fresh]) await x.ctx.setOffline(false);
  // the browser logs a request the network refused when it gives up on it, which can be after the network is back
  await page.waitForTimeout(3_000);
  expect(errors, "no page errors in any state").toEqual([]);
  const forced = (e: string) =>
    /status of 500|ERR_INTERNET_DISCONNECTED|ERR_FAILED|internetdisconnected|net::ERR/.test(e);
  for (const x of [p, owner, fresh]) x.errors.splice(0, x.errors.length, ...x.errors.filter((e) => !forced(e)));
});
