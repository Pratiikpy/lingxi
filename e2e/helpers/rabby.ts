/**
 * A real wallet extension, driven as a person drives it (QA_MASTER_GUIDE Part 7, HUMAN_QA_AUTOMATION_GUIDE §4): Rabby
 * (RabbyHub/Rabby v0.94.16, its GitHub release, sha256 e217124786b10482896287e17308c0d1609db3e2084fd0f62cf2b7a54b114110,
 * unpacked into e2e/fixtures/rabby/ext and ignored by git) in a persistent, headed Chrome profile of its own, a throwaway
 * key imported on first run, usage data left off, and X Layer's RPC in Rabby pointed at the suite's fork, so nothing
 * reaches mainnet. Its popups are found as pages at chrome-extension://<id>/notification.html and pressed with raw
 * input events, which Rabby's repainting popup does not drop. Shared by journeys 21 and 32.
 */
import { spawn } from "node:child_process";
import { join } from "node:path";
import { chromium, type BrowserContext, type Page } from "@playwright/test";
import { expect } from "../fixtures";

export const RABBY_EXT = join(__dirname, "..", "fixtures", "rabby", "ext");

type Box = { x: number; y: number; width: number; height: number };

/** Raw input events at a box's centre: Playwright's own click can drop on Rabby's popup (guide §4.5). */
export async function rawClick(page: Page, box: Box): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const [x, y] = [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)];
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x,
    y,
    button: "left",
    buttons: 0,
    clickCount: 1,
  });
  await cdp.detach().catch(() => {});
}

/** A Chrome profile with Rabby loaded, headed (extensions need a window), and Rabby's extension id. */
export async function launchRabby(profile: string, viewport = { width: 1280, height: 800 }) {
  const ctx = await chromium.launchPersistentContext(profile, {
    headless: false,
    viewport,
    args: [`--disable-extensions-except=${RABBY_EXT}`, `--load-extension=${RABBY_EXT}`],
  });
  let id = "";
  for (let i = 0; i < 60 && !id; i++) {
    const sw = ctx.serviceWorkers().find((w) => w.url().startsWith("chrome-extension://"));
    if (sw) id = sw.url().split("/")[2]!;
    else await new Promise((r) => setTimeout(r, 500));
  }
  expect(id, "Rabby is loaded").not.toBe("");
  return { ctx, id };
}

/**
 * Rabby's first run, as a person does it: the throwaway key imported, a password set, usage data left off; then X
 * Layer's RPC in Rabby pointed at the fork. `addressStart` is the start of the key's address as Rabby shows it.
 */
export async function setUpRabby(
  ctx: BrowserContext,
  id: string,
  o: { key: string; addressStart: string; rpc?: string; shot: (page: Page, name: string) => Promise<unknown> },
): Promise<Page> {
  const password = `lingxi-rabby-${Date.now()}`;
  const rabby = await ctx.newPage();
  await rabby.goto(`chrome-extension://${id}/index.html#/new-user/guide`);
  await rabby.getByRole("button", { name: "I already have an address" }).click();
  await rabby
    .getByText(/Seed Phrase or Private Key/i)
    .first()
    .click();
  await rabby.getByText("Private Key", { exact: true }).click();
  await rabby.locator("textarea, input").first().click();
  await rabby.keyboard.type(o.key, { delay: 5 });
  await expect(
    rabby.getByText(new RegExp(o.addressStart, "i")).first(),
    "Rabby reads the address the key belongs to",
  ).toBeVisible();
  await rabby.getByRole("button", { name: "Next" }).click();
  const pw = rabby.locator('input[type="password"]');
  await pw.nth(0).fill(password);
  await pw.nth(1).fill(password);
  // "Help improve Rabby": the most private choice, off
  const usage = rabby.locator('button[role="switch"], .ant-switch, input[type="checkbox"]').first();
  if (
    (await usage.count()) &&
    ((await usage.getAttribute("aria-checked")) === "true" || (await usage.isChecked().catch(() => false)))
  )
    await usage.click();
  await o.shot(rabby, "01-password");
  await rabby.getByRole("button", { name: "Confirm" }).click();
  await expect(rabby.getByText("Address Imported")).toBeVisible({ timeout: 30_000 });
  await o.shot(rabby, "02-imported");

  // X Layer's RPC in Rabby: the fork, so every read and every transaction stays on it
  if (!o.rpc) return rabby;
  await rabby.goto(`chrome-extension://${id}/index.html#/custom-rpc`);
  await rabby.getByRole("button", { name: "Modify RPC URL" }).click();
  const search = rabby.locator('input[placeholder*="earch" i]').first();
  if (await search.count()) await search.fill("X Layer");
  await rabby.getByText("X Layer", { exact: true }).first().click();
  const url = rabby.locator("input").last();
  await url.fill(o.rpc);
  await o.shot(rabby, "03-rpc");
  await rabby
    .getByRole("button", { name: /^(Save|Confirm|Add)$/ })
    .first()
    .click();
  await expect(rabby.getByText(o.rpc).first(), "the fork is X Layer's RPC in Rabby").toBeVisible({
    timeout: 30_000,
  });
  await o.shot(rabby, "04-rpc-saved");
  return rabby;
}

/** The next Rabby popup to open within `ms`, or null. */
export async function nextPopup(ctx: BrowserContext, id: string, ms = 30_000): Promise<Page | null> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const popup = ctx
      .pages()
      .find((p) => !p.isClosed() && p.url().includes(id) && p.url().includes("notification.html"));
    if (popup) return popup;
    await new Promise((r) => setTimeout(r, 400));
  }
  return null;
}

/** What a popup says, in one line. */
export const popupText = async (popup: Page): Promise<string> =>
  (
    await popup
      .locator("body")
      .innerText()
      .catch(() => "")
  ).replace(/\s+/g, " ");

/**
 * Rabby's safety alerts (an unlisted site, a new address) hold its button until the player has read them and chosen to
 * go on: "Ignore all", as a player who knows this site would (guide §4.6). True when there was one.
 */
export async function readAlerts(popup: Page): Promise<boolean> {
  const ignore = popup.getByText(/^Ignore all$/i).first();
  if (!(await ignore.isVisible().catch(() => false))) return false;
  const ib = await ignore.boundingBox().catch(() => null);
  if (ib) await rawClick(popup, ib);
  await new Promise((r) => setTimeout(r, 1_200));
  return true;
}

/** Presses a popup's main button (Connect, Confirm, Sign…) once it is enabled; true when pressed. */
export async function pressMain(popup: Page, tries = 40): Promise<boolean> {
  for (let i = 0; i < tries && !popup.isClosed(); i++) {
    await readAlerts(popup);
    const cta = popup
      .getByRole("button", { name: /^(Connect|Confirm|Sign|Approve|Switch network|Add|Allow)$/ })
      .first();
    const box = (await cta.isVisible().catch(() => false)) ? await cta.boundingBox().catch(() => null) : null;
    if (box && (await cta.isEnabled().catch(() => false))) {
      await rawClick(popup, box);
      await new Promise((r) => setTimeout(r, 2_000));
      return true;
    }
    await new Promise((r) => setTimeout(r, 1_000));
  }
  return false;
}

/** Presses a popup's Cancel (or Reject); true when pressed. */
export async function pressCancel(popup: Page): Promise<boolean> {
  for (let i = 0; i < 20 && !popup.isClosed(); i++) {
    const no = popup.getByRole("button", { name: /^(Cancel|Reject)$/ }).first();
    const box = (await no.isVisible().catch(() => false)) ? await no.boundingBox().catch(() => null) : null;
    if (box) {
      await rawClick(popup, box);
      await new Promise((r) => setTimeout(r, 1_500));
      return true;
    }
    await new Promise((r) => setTimeout(r, 1_000));
  }
  return false;
}

/** Rabby's popups, each photographed then confirmed, until none opens for a while (guide §4.6, drain). */
export async function drainPopups(
  ctx: BrowserContext,
  id: string,
  label: string,
  shot: (page: Page, name: string) => Promise<unknown>,
  max = 6,
): Promise<string[]> {
  const seen: string[] = [];
  for (let n = 1; n <= max; n++) {
    const popup = await nextPopup(ctx, id);
    if (!popup) break;
    await popup.waitForTimeout(4_500);
    seen.push((await popupText(popup)).slice(0, 160));
    for (let tries = 0; tries < 40 && !popup.isClosed(); tries++) {
      await shot(popup, `${label}-popup-${n}`);
      if (await readAlerts(popup)) await shot(popup, `${label}-popup-${n}-alert-read`);
      const cta = popup
        .getByRole("button", { name: /^(Connect|Confirm|Sign|Approve|Switch network|Add|Allow)$/ })
        .first();
      const box = (await cta.isVisible().catch(() => false)) ? await cta.boundingBox().catch(() => null) : null;
      if (box && (await cta.isEnabled().catch(() => false))) {
        await rawClick(popup, box);
        await new Promise((r) => setTimeout(r, 3_000));
      } else await new Promise((r) => setTimeout(r, 1_000));
    }
  }
  return seen;
}

/** The game, served as a player gets it: no built-in key, against the fork and a server; `env` adds to its build. */
export function serveWalletGame(rpc: string, api: string, port: number, env: NodeJS.ProcessEnv = {}) {
  const vite = join(__dirname, "..", "..", "apps", "web", "node_modules", "vite", "bin", "vite.js");
  const all: NodeJS.ProcessEnv = {
    ...process.env,
    LINGXI_E2E: "1",
    VITE_CHAIN: "rehearsal",
    VITE_RPC: rpc,
    VITE_API_URL: api,
    VITE_LIVE_URL: `${api.replace("http", "ws")}/live`,
    ...env,
  };
  // no built-in key: the wallet is the extension's
  delete all.VITE_DEV_KEY;
  return spawn(process.execPath, [vite, "--port", String(port), "--strictPort", "--host", "localhost"], {
    cwd: join(__dirname, "..", "..", "apps", "web"),
    env: all,
    stdio: "ignore",
  });
}
