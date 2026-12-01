/**
 * Journey 21, wallet ways, with a real wallet extension: Rabby (RabbyHub/Rabby v0.94.16, its GitHub release, sha256
 * e217124786b10482896287e17308c0d1609db3e2084fd0f62cf2b7a54b114110, unpacked into e2e/fixtures/rabby/ext and ignored
 * by git), driven as a person drives it, after QA_MASTER_GUIDE and HUMAN_QA_AUTOMATION_GUIDE §4: a persistent Chrome
 * profile of its own, the first-run import of a throwaway key (test account 3 of the public test mnemonic, funded only
 * on the suite's fork), usage data left off, and X Layer's RPC in Rabby pointed at the fork, so nothing reaches
 * mainnet. The game is served without a built-in key, as a player gets it, against the fork and the suite's server.
 *
 * The player keeps a pet on X Layer with the wallet: the game asks Rabby for the account and the network, then for the
 * transaction; every popup is photographed before it is confirmed (what the player signs), and the result is read back
 * from the chain: the registry holds the pet, owned by the Rabby account.
 *
 * Desktop light English only: the wallet is a desktop browser's (the plan's full play), and Chrome extensions need a
 * headed window.
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type BrowserContext, type Page } from "@playwright/test";
import { parseAbi, toHex } from "viem";
import { RABBY_GAME_PORT, testAccount } from "../harness/run";
import { expect } from "../fixtures";
import { forkOf } from "../helpers/chain";
import { test } from "./play";
import { onTheGreen, openBoard, serverTime } from "../helpers/village";
import { villageWeek, voteOpens, weekStart } from "../../packages/game/src/village";

const HOUR = 3_600_000;

const EXT = join(__dirname, "..", "fixtures", "rabby", "ext");
const PASSWORD = `lingxi-rabby-${Date.now()}`;
const ACCOUNT = testAccount(3);
const KEY = toHex(ACCOUNT.getHdKey().privateKey!);
const OUT = join(__dirname, "..", "..", "..", "qa", "play", new Date().toISOString().slice(0, 10), "21-rabby");
const REG = parseAbi(["function ownerOf(uint256 id) view returns (address)"]);

const shot = (page: Page, name: string) => page.screenshot({ path: join(OUT, `${name}.png`) }).catch(() => {});

/** Raw input events at a box's centre: Playwright's own click can drop on Rabby's popup (guide §4.5). */
async function rawClick(page: Page, box: { x: number; y: number; width: number; height: number }): Promise<void> {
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

/** Rabby's popups, each photographed then confirmed, until none opens for a while (guide §4.6, drain). */
async function drainPopups(ctx: BrowserContext, id: string, label: string, max = 6): Promise<string[]> {
  const seen: string[] = [];
  for (let n = 1; n <= max; n++) {
    let popup: Page | undefined;
    for (let i = 0; i < 60 && !popup; i++) {
      popup = ctx.pages().find((p) => !p.isClosed() && p.url().includes(id) && p.url().includes("notification.html"));
      if (!popup) await new Promise((r) => setTimeout(r, 500));
    }
    if (!popup) break;
    await popup.waitForTimeout(4_500);
    seen.push(
      (
        await popup
          .locator("body")
          .innerText()
          .catch(() => "")
      )
        .replace(/\s+/g, " ")
        .slice(0, 160),
    );
    for (let tries = 0; tries < 40 && !popup.isClosed(); tries++) {
      await shot(popup, `${label}-popup-${n}`);
      // Rabby's safety alerts (an unlisted site, a new address) hold its button until the player has read them and
      // chosen to go on: "Ignore all", as a player who knows this site would (guide §4.6)
      const ignore = popup.getByText(/^Ignore all$/i).first();
      if (await ignore.isVisible().catch(() => false)) {
        const ib = await ignore.boundingBox().catch(() => null);
        if (ib) await rawClick(popup, ib);
        await new Promise((r) => setTimeout(r, 1_200));
        await shot(popup, `${label}-popup-${n}-alert-read`);
      }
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

/** The game, served as a player gets it: no built-in key, against the fork and the suite's server. */
function serveGame(rpc: string, api: string, port: number) {
  const vite = join(__dirname, "..", "..", "apps", "web", "node_modules", "vite", "bin", "vite.js");
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    LINGXI_E2E: "1",
    VITE_CHAIN: "rehearsal",
    VITE_RPC: rpc,
    VITE_API_URL: api,
    VITE_LIVE_URL: `${api.replace("http", "ws")}/live`,
  };
  // no built-in key: the wallet is the extension's
  delete env.VITE_DEV_KEY;
  return spawn(process.execPath, [vite, "--port", String(port), "--strictPort", "--host", "localhost"], {
    cwd: join(__dirname, "..", "..", "apps", "web"),
    env,
    stdio: "ignore",
  });
}

test("journey 21: keep a pet on X Layer with a real wallet extension (Rabby), read back from the chain", async ({
  run,
}) => {
  test.skip(!!process.env.LINGXI_PLAY_SITE, "the fork only: a wallet extension pays gas");
  test.setTimeout(900_000);
  mkdirSync(OUT, { recursive: true });
  const fork = await forkOf(run);
  const port = RABBY_GAME_PORT;
  const game = serveGame(run.fork.rpc, run.api, port);
  const profile = join(run.dir, "rabby-profile");
  const ctx = await chromium.launchPersistentContext(profile, {
    headless: false,
    viewport: { width: 1280, height: 800 },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  try {
    let id = "";
    for (let i = 0; i < 60 && !id; i++) {
      const sw = ctx.serviceWorkers().find((w) => w.url().startsWith("chrome-extension://"));
      if (sw) id = sw.url().split("/")[2]!;
      else await new Promise((r) => setTimeout(r, 500));
    }
    expect(id, "Rabby is loaded").not.toBe("");
    const rabby = await ctx.newPage();

    // first run: the throwaway key imported, a password set, usage data left off
    await rabby.goto(`chrome-extension://${id}/index.html#/new-user/guide`);
    await rabby.getByRole("button", { name: "I already have an address" }).click();
    await rabby
      .getByText(/Seed Phrase or Private Key/i)
      .first()
      .click();
    await rabby.getByText("Private Key", { exact: true }).click();
    await rabby.locator("textarea, input").first().click();
    await rabby.keyboard.type(KEY, { delay: 5 });
    await expect(rabby.getByText(/0x90F79b/i).first(), "Rabby reads the address the key belongs to").toBeVisible();
    await rabby.getByRole("button", { name: "Next" }).click();
    const pw = rabby.locator('input[type="password"]');
    await pw.nth(0).fill(PASSWORD);
    await pw.nth(1).fill(PASSWORD);
    // "Help improve Rabby": the most private choice, off
    const usage = rabby.locator('button[role="switch"], .ant-switch, input[type="checkbox"]').first();
    if (
      (await usage.count()) &&
      ((await usage.getAttribute("aria-checked")) === "true" || (await usage.isChecked().catch(() => false)))
    )
      await usage.click();
    await shot(rabby, "01-password");
    await rabby.getByRole("button", { name: "Confirm" }).click();
    await expect(rabby.getByText("Address Imported")).toBeVisible({ timeout: 30_000 });
    await shot(rabby, "02-imported");

    // X Layer's RPC in Rabby: the fork, so every read and every transaction stays on it
    await rabby.goto(`chrome-extension://${id}/index.html#/custom-rpc`);
    await rabby.getByRole("button", { name: "Modify RPC URL" }).click();
    const search = rabby.locator('input[placeholder*="earch" i]').first();
    if (await search.count()) await search.fill("X Layer");
    await rabby.getByText("X Layer", { exact: true }).first().click();
    const url = rabby.locator("input").last();
    await url.fill(run.fork.rpc);
    await shot(rabby, "03-rpc");
    await rabby
      .getByRole("button", { name: /^(Save|Confirm|Add)$/ })
      .first()
      .click();
    await expect(rabby.getByText(run.fork.rpc).first(), "the fork is X Layer's RPC in Rabby").toBeVisible({
      timeout: 30_000,
    });
    await shot(rabby, "04-rpc-saved");

    // the game, as a player opens it, and the pet kept with the wallet
    const page = await ctx.newPage();
    for (let i = 0; i < 90; i++) {
      const ok = await page.goto(`http://localhost:${port}/play.html`).then(
        () => true,
        () => false,
      );
      if (ok) break;
      await page.waitForTimeout(1_000);
    }
    await page.locator(".hatch").first().waitFor({ timeout: 120_000 });
    await page.locator("div[data-prerender]").waitFor({ state: "detached" });
    await page.evaluate(() => localStorage.setItem("lingxi.reveal.v1", "1"));
    await page.fill("#pet-name", "Momo");
    await page.click(".hatch-go");
    await page.locator(".stage").waitFor();
    await page.waitForTimeout(1_500);
    for (let i = 0; i < 3 && (await page.locator(".fam-modal").count()); i++) {
      await page.locator(".fam-modal button").last().click();
      await page.waitForTimeout(400);
    }
    await page.locator(".tab[data-hint=tab-me]").click();
    const keep = page.locator(".sheet [data-hint=keep]").first();
    await keep.scrollIntoViewIfNeeded();
    await expect(keep).toContainText("Keep Momo on X Layer");
    await shot(page, "05-keep");
    await keep.click();
    const asked = await drainPopups(ctx, id, "06-keep");
    test.info().annotations.push({ type: "Rabby asked", description: asked.join(" || ") });
    expect(asked.length, "Rabby asked the player").toBeGreaterThan(0);

    // read back from the chain: the pet is kept, owned by the Rabby account
    await page.waitForFunction(
      () =>
        Object.values(
          JSON.parse(localStorage.getItem("lingxi.chain.v2") ?? "{}") as Record<string, { petId?: string } | null>,
        ).some((r) => r && r.petId),
      undefined,
      { timeout: 180_000 },
    );
    const petId = await page.evaluate(
      () =>
        Object.values(
          JSON.parse(localStorage.getItem("lingxi.chain.v2") ?? "{}") as Record<string, { petId?: string } | null>,
        ).find((r) => r && r.petId)!.petId!,
    );
    const owner = await fork.pub.readContract({
      address: fork.d.registry,
      abi: REG,
      functionName: "ownerOf",
      args: [BigInt(petId)],
    });
    expect(owner.toLowerCase(), "owned by the Rabby account").toBe(ACCOUNT.address.toLowerCase());
    await shot(page, "07-kept");

    // row V: a verified vote on the village board, its keeper's signature asked of the wallet. Next Monday a lesson is
    // proposed (the voter key is met); on Saturday the vote is marked verified as the kept pet's keeper
    const no = villageWeek(Date.now()).no + 1;
    serverTime(run, weekStart(no) + 10 * HOUR);
    await onTheGreen(page);
    for (let i = 0; i < 3 && (await page.locator(".fam-modal").count()); i++) {
      await page.locator(".fam-modal button").last().click();
      await page.waitForTimeout(400);
    }
    await openBoard(page);
    await page.getByRole("button", { name: /Propose a lesson for Sprout/ }).click();
    await page.getByRole("button", { name: "Look at it" }).click();
    await page.getByRole("button", { name: "Propose to the village" }).click();
    await expect(page.locator(".village-msg.is-good")).toContainText("Proposed.");
    await page.keyboard.press("Escape");
    serverTime(run, voteOpens(no) + 2 * HOUR);
    await openBoard(page);
    await expect(page.locator(".village-verify input")).toBeChecked();
    await shot(page, "08-village-vote");
    await page.getByRole("button", { name: "Vote for this" }).first().click();
    const signed = await drainPopups(ctx, id, "09-village-sign", 3);
    test.info().annotations.push({ type: "Rabby asked for the vote", description: signed.join(" || ") || "nothing" });
    await expect(page.locator(".village-msg.is-good")).toContainText("marked verified as Momo", { timeout: 60_000 });
    await shot(page, "10-village-voted");
    // read back from the server: one vote, verified, by this pet's keeper
    const v = (await (await fetch(`${run.api}/api/village`)).json()) as {
      proposals: { votes: number; verified: number }[];
    };
    expect(v.proposals[0]).toMatchObject({ votes: 1, verified: 1 });
  } finally {
    await ctx.close().catch(() => {});
    game.kill();
  }
});
