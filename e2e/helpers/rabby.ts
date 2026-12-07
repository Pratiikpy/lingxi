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

/**
 * Rabby's words in the two languages its window shows here: English, and Simplified Chinese when the browser's language
 * is Chinese (Rabby follows it on first run, as a Chinese player's Rabby does). Taken from Rabby's own
 * locales/{en,zh-CN}/messages.json in the pinned build.
 */
const RABBY_WORDS: Record<string, string> = {
  "I already have an address": "我已经有一个地址",
  "Seed Phrase or Private Key": "助记词或私钥",
  "Private Key": "私钥",
  Next: "下一步",
  Confirm: "确认",
  "Address Imported": "地址已导入",
  "Modify RPC URL": "修改 RPC URL",
  Save: "保存",
  Add: "添加",
  Connect: "连接",
  Sign: "签名",
  Approve: "授权",
  Allow: "允许",
  Cancel: "取消",
  "Ignore all": "忽略所有|忽略全部",
  "View Raw": "查看原始数据",
  "Advanced Settings": "高级设置",
  "Interact contract": "与合约交互",
  "Simulation Results": "交易模拟结果",
  "Simulation Failed": "交易模拟失败",
  "Unknown Signature Type": "未知签名类型",
  "Contract Call": "合约调用",
  "Send Token": "发送代币",
};
/** a word as a pattern; Chinese words allow a space between characters, as Rabby's buttons draw two-character words
 * ("确 认", antd's spacing) */
const esc = (w: string) => {
  const e = w.replace(/[.*+?^${}()[\]\\]/g, "\\$&");
  return /[㐀-鿿]/.test(w) ? [...e].join("\\s?") : e;
};
/** A pattern for Rabby's words in either language: `rabbySays("Confirm", "Sign")` is /^(Confirm|确认|Sign|签名)$/. */
export function rabbySays(...words: string[]): RegExp {
  const all = words.flatMap((w) => [esc(w), ...(RABBY_WORDS[w] ? RABBY_WORDS[w]!.split("|").map(esc) : [])]);
  return new RegExp(`^(${all.join("|")})$`, "i");
}
/** The same words found anywhere in a popup's text. */
export function rabbyMentions(...words: string[]): RegExp {
  const all = words.flatMap((w) => [esc(w), ...(RABBY_WORDS[w] ? RABBY_WORDS[w]!.split("|").map(esc) : [])]);
  return new RegExp(`(${all.join("|")})`, "i");
}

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

/**
 * The look a wallet journey is played in (plan 47 step 4): a phone-sized or desktop game page, light or dark, English or
 * Chinese. It comes from LINGXI_RABBY_LOOK (`phone-dark-zh`); the default is the look the journeys were first played in,
 * desktop, light, English. Rabby's own popups stay desktop windows whatever the look, as a phone-sized browser window
 * with an extension gets them; the colour scheme is the browser's, so Rabby follows it as it would on that machine.
 * Chinese is the browser's language (navigator.language), which is how the game chooses it for a new player; Rabby
 * keeps the browser's interface language (chrome.i18n), which the window keeps in English here.
 */
export interface WalletLook {
  size: "phone" | "desktop";
  scheme: "light" | "dark";
  lang: "en" | "zh";
}
export const DEFAULT_WALLET_LOOK: WalletLook = { size: "desktop", scheme: "light", lang: "en" };
/** The game page's size in each look; the browser window (and so Rabby's popups) stays at the desktop size. */
export const WALLET_VIEWPORT = { phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 800 } } as const;

export function walletLook(spec = process.env.LINGXI_RABBY_LOOK): WalletLook {
  if (!spec) return DEFAULT_WALLET_LOOK;
  const m = /^(phone|desktop)-(light|dark)-(en|zh)$/.exec(spec.trim());
  if (!m) throw new Error(`LINGXI_RABBY_LOOK is "${spec}"; it is <phone|desktop>-<light|dark>-<en|zh>`);
  return { size: m[1] as WalletLook["size"], scheme: m[2] as WalletLook["scheme"], lang: m[3] as WalletLook["lang"] };
}
export const walletLookName = (l: WalletLook): string => `${l.size}-${l.scheme}-${l.lang}`;
export const isDefaultLook = (l: WalletLook): boolean => walletLookName(l) === walletLookName(DEFAULT_WALLET_LOOK);

/** A Chrome profile with Rabby loaded, headed (extensions need a window), and Rabby's extension id. */
export async function launchRabby(profile: string, look: WalletLook = DEFAULT_WALLET_LOOK) {
  const ctx = await chromium.launchPersistentContext(profile, {
    headless: false,
    viewport: WALLET_VIEWPORT.desktop,
    colorScheme: look.scheme,
    ...(look.lang === "zh" ? { locale: "zh-CN" } : {}),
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
  o: {
    key: string;
    addressStart: string;
    rpc?: string;
    shot: (page: Page, name: string) => Promise<unknown>;
    /** the password set on first run, for a journey that locks Rabby and unlocks it again (W11) */
    password?: string;
  },
): Promise<Page> {
  const password = o.password ?? `lingxi-rabby-${Date.now()}`;
  const rabby = await ctx.newPage();
  await rabby.goto(`chrome-extension://${id}/index.html#/new-user/guide`);
  await rabby.getByRole("button", { name: rabbySays("I already have an address") }).click();
  await rabby.getByText(rabbyMentions("Seed Phrase or Private Key")).first().click();
  await rabby.getByText(rabbySays("Private Key")).first().click();
  await rabby.locator("textarea, input").first().click();
  await rabby.keyboard.type(o.key, { delay: 5 });
  await expect(
    rabby.getByText(new RegExp(o.addressStart, "i")).first(),
    "Rabby reads the address the key belongs to",
  ).toBeVisible();
  await rabby.getByRole("button", { name: rabbySays("Next") }).click();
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
  // the switch slides for a moment: the picture is taken once it reads off, so it shows the choice made
  if (await usage.count()) await expect(usage, "usage data left off").not.toHaveAttribute("aria-checked", "true");
  await rabby.waitForTimeout(400);
  await o.shot(rabby, "01-password");
  await rabby.getByRole("button", { name: rabbySays("Confirm") }).click();
  await expect(rabby.getByText(rabbySays("Address Imported"))).toBeVisible({ timeout: 30_000 });
  await o.shot(rabby, "02-imported");

  // X Layer's RPC in Rabby: the fork, so every read and every transaction stays on it
  if (!o.rpc) return rabby;
  await rabby.goto(`chrome-extension://${id}/index.html#/custom-rpc`);
  await rabby.getByRole("button", { name: rabbySays("Modify RPC URL") }).click();
  const search = rabby.locator('input[placeholder*="earch" i], input[placeholder*="搜索"]').first();
  if (await search.count()) await search.fill("X Layer");
  // the chain list slides up: a press while it moves can miss the row, so it is pressed until the chain's RPC form (a
  // second drawer with an input of its own) has opened over the list
  const inputs = await rabby.locator("input").count();
  // batch 4 (HB4-2): four presses were once not enough while the PC was busy; it is pressed up to ten times, then said
  let formOpen = false;
  for (let i = 0; i < 10 && !formOpen; i++) {
    await rabby.waitForTimeout(600 + i * 300);
    // raw input at the row's drawn box: Playwright's own click can drop on Rabby's repainting list (as on its popups)
    const row = rabby
      .locator(".select-chain-item-name", { hasText: /^X Layer$/ })
      .filter({ visible: true })
      .first();
    const box = await row.boundingBox();
    if (box) await rawClick(rabby, box);
    else await rabby.getByText("X Layer", { exact: true }).first().click();
    formOpen = await expect
      .poll(() => rabby.locator("input").count(), { timeout: 3_000 })
      .toBeGreaterThan(inputs)
      .then(
        () => true,
        () => false,
      );
  }
  if (!formOpen) throw new Error("Rabby's RPC form for X Layer did not open after ten presses on the chain's row");
  const url = rabby.locator("input").last();
  await url.fill(o.rpc);
  await o.shot(rabby, "03-rpc");
  // the form slides up under the chain list; on the busy PC its Save took longer than a click's 20 s to be pressable
  // (HB6-3, batch 6 journey 38 run 3)
  await rabby
    .getByRole("button", { name: rabbySays("Save", "Confirm", "Add") })
    .first()
    .click({ timeout: 90_000 });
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
  const ignore = popup.getByText(rabbySays("Ignore all")).first();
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
      .getByRole("button", {
        name: rabbySays("Connect", "Confirm", "Sign", "Approve", "Switch network", "Add", "Allow"),
      })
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
    const no = popup.getByRole("button", { name: rabbySays("Cancel", "Reject") }).first();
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
        .getByRole("button", {
          name: rabbySays("Connect", "Confirm", "Sign", "Approve", "Switch network", "Add", "Allow"),
        })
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

/**
 * Locks Rabby as a person does it: the dashboard's settings (the gear), then "Lock Wallet" (batch 7, W11). Returns the
 * page left on Rabby's unlock screen.
 */
export async function lockRabby(ctx: BrowserContext, id: string): Promise<Page> {
  const rabby = await ctx.newPage();
  await rabby.goto(`chrome-extension://${id}/index.html#/dashboard`);
  await rabby.waitForTimeout(2_500);
  // Rabby's own shortcut for its "Lock Wallet" setting (Ctrl + L, shown beside it in the settings), on its own page
  await rabby
    .locator("body")
    .click({ position: { x: 640, y: 560 } })
    .catch(() => {});
  await rabby.keyboard.press("Control+KeyL");
  const locked = rabby.locator('input[type="password"]').first();
  if (
    !(await locked.waitFor({ timeout: 8_000 }).then(
      () => true,
      () => false,
    ))
  ) {
    // the setting itself: the gear, then "Lock Wallet"
    const lock = rabby.getByText(/^(Lock Wallet|锁定钱包)$/).first();
    for (let i = 0; i < 5 && !(await lock.isVisible().catch(() => false)); i++) {
      const gear = rabby.locator("header img, [class*=header] img, [class*=Header] img").last();
      const box = await gear.boundingBox().catch(() => null);
      if (box) await rawClick(rabby, box);
      await rabby.waitForTimeout(1_200);
    }
    const lb = await lock.boundingBox();
    if (!lb) throw new Error("Rabby's Lock Wallet was not found");
    await rawClick(rabby, lb);
    await locked.waitFor({ timeout: 10_000 });
  }
  return rabby;
}

/** Types the password into a Rabby page showing its unlock screen and presses Unlock; true when it was there. */
export async function unlockRabby(page: Page, password: string): Promise<boolean> {
  const field = page.locator('input[type="password"]').first();
  if (!(await field.isVisible().catch(() => false))) return false;
  await field.click();
  await field.fill(password);
  const go = page.getByRole("button", { name: /^(Unlock|解锁)$/ }).first();
  const box = await go.boundingBox();
  if (box) await rawClick(page, box);
  else await page.keyboard.press("Enter");
  // Rabby closes its unlock window once unlocked and opens the request in a new one
  await new Promise((r) => setTimeout(r, 2_000));
  return true;
}

/** Imports one more private key into Rabby (its "Import Private Key" page); Rabby makes it the current address. */
export async function importKey(ctx: BrowserContext, id: string, key: string, addressStart: string): Promise<Page> {
  const rabby = await ctx.newPage();
  await rabby.goto(`chrome-extension://${id}/index.html#/import/key`);
  await rabby.locator("textarea, input").first().waitFor();
  await rabby.locator("textarea, input").first().click();
  await rabby.keyboard.type(key, { delay: 5 });
  await rabby.waitForTimeout(1_200);
  await rabby.getByRole("button", { name: rabbySays("Confirm") }).click();
  await expect(rabby.getByText(new RegExp(addressStart, "i")).first()).toBeVisible({ timeout: 30_000 });
  return rabby;
}

/**
 * Makes the address starting `addressStart` Rabby's current one, from its address list (#/switch-address), as a person
 * picks an account there.
 */
export async function switchAccount(ctx: BrowserContext, id: string, addressStart: string): Promise<Page> {
  const rabby = await ctx.newPage();
  await rabby.goto(`chrome-extension://${id}/index.html#/switch-address`);
  await rabby.waitForTimeout(2_500);
  const start = addressStart.slice(0, 8).toLowerCase();
  const rows = rabby.getByText(new RegExp(`^${start}`, "i"));
  // the list repeats the current address at its top: the last match is the row in the list
  const row = rows.last();
  const box = await row.boundingBox();
  if (!box) throw new Error(`Rabby lists no address starting ${start}`);
  await rawClick(rabby, box);
  await rabby.waitForTimeout(2_000);
  return rabby;
}

/** Sets a transaction popup's gas limit in its Advanced Settings, as a player can (F10, W17). */
export async function setGasLimitIn(popup: Page, limit: bigint): Promise<void> {
  await popup.getByText(rabbySays("Advanced Settings")).first().click();
  const input = popup.locator("input.popup-input").first();
  await input.waitFor({ timeout: 10_000 });
  await input.click();
  await popup.keyboard.press("Control+A");
  await popup.keyboard.type(String(limit), { delay: 20 });
  const ok = popup
    .locator(".ant-drawer-content, .ant-modal-content")
    .getByRole("button", { name: rabbySays("Confirm") })
    .last();
  const box = await ok.boundingBox();
  if (box) await rawClick(popup, box);
  await popup.waitForTimeout(1_500);
}
