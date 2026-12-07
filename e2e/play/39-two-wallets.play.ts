/**
 * Journey 39, two wallets in one browser (Half B batch 5: row W12 of tapeout/48-HALF-B-COVERAGE-MAP.md, the live check of
 * HB7-8's wallet choice). One Chrome profile holds Rabby (test account 5, its X Layer pointed at the suite's fork) and
 * OKX Wallet (test account 6, a public test key, set up as a person does it: import a private key, EVM networks, a
 * password). OKX Wallet is never given the fork, so nothing in it is ever confirmed: each of its prompts is turned down.
 * A player keeps a pet on X Layer:
 *   - the game asks which wallet, naming both (WalletChoice), before any wallet is asked anything;
 *   - Rabby chosen: Rabby's prompt opens and OKX Wallet's does not; turned down: the game's own words; pressed again,
 *     the choice is kept (no question) and Rabby alone is asked;
 *   - the choice forgotten (a fresh page with the device's choice cleared), OKX Wallet chosen: OKX Wallet's prompt opens
 *     and Rabby's does not; turned down, the game's words.
 * Evidence: LINGXI_BATCH5_OUT (default qa/play/<today>/halfb-batch5/j39).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type BrowserContext, type Frame, type Page, chromium } from "@playwright/test";
import { toHex } from "viem";
import { RABBY_GAME_PORT, testAccount } from "../harness/run";
import { answers, start, stop, waitFor, type Started } from "../harness/procs";
import { dismiss, expect, sheet } from "../fixtures";
import { forkOf, reach } from "../helpers/chain";
import { RABBY_EXT, nextPopup, popupText, pressCancel, setUpRabby } from "../helpers/rabby";
import { test } from "./play";

const OUT =
  process.env.LINGXI_BATCH5_OUT ??
  join(__dirname, "..", "..", "..", "qa", "play", new Date().toISOString().slice(0, 10), "halfb-batch5", "j39");
/** OKX Wallet 4.27.3, unpacked from the Chrome Web Store's own package (never committed: a third party's build) */
const OKX_EXT = process.env.LINGXI_OKX_EXT ?? "";
const RABBY = testAccount(5);
const OKX = testAccount(6);

const evidence: { checks: Array<{ what: string; ok: boolean; detail?: string }>; notes: string[]; errors: string[] } = {
  checks: [],
  notes: [],
  errors: [],
};
const save = () => writeFileSync(join(OUT, "evidence.json"), JSON.stringify(evidence, null, 2));
const check = (what: string, ok: boolean, detail?: unknown) => {
  evidence.checks.push({ what, ok, ...(detail === undefined ? {} : { detail: String(detail).slice(0, 600) }) });
  save();
  return ok;
};

/** The extension ids of the profile's two wallets, read from their background workers. */
async function idsOf(ctx: BrowserContext): Promise<string[]> {
  for (let i = 0; i < 60; i++) {
    const ids = [...new Set(ctx.serviceWorkers().map((w) => w.url().split("/")[2]!))];
    if (ids.length >= 2) return ids;
    await new Promise((r) => setTimeout(r, 500));
  }
  return [...new Set(ctx.serviceWorkers().map((w) => w.url().split("/")[2]!))];
}

/**
 * OKX Wallet's first run, as a person does it (learned screen by screen, batch 5): Import wallet, "Seed phrase or
 * private key", the security reminder's OK, the Private key tab, the key, Confirm, EVM-compatible networks, Password,
 * the password twice, Confirm, and the terms notice. Its forms live in a frame of their own (ses.html).
 */
async function setUpOkx(ctx: BrowserContext, key: string, shot: (p: Page, n: string) => Promise<void>): Promise<Page> {
  let p: Page | undefined;
  for (let i = 0; i < 60 && !p; i++) {
    p = ctx.pages().find((x) => x.url().includes("web-onboarding"));
    if (!p) await new Promise((r) => setTimeout(r, 500));
  }
  if (!p) throw new Error("OKX Wallet's first-run page did not open");
  for (const x of ctx.pages()) if (x !== p && /web3\.okx\.com/.test(x.url())) await x.close().catch(() => {});
  // the first screens are drawn in the page itself, the key and password forms in a frame of their own (ses.html)
  const ses = (): Frame => {
    const f = p.frames().find((x) => x.url().includes("ses.html"));
    if (!f) throw new Error("OKX Wallet's form frame is not there");
    return f;
  };
  const press = async (text: string) => {
    for (let i = 0; i < 60; i++) {
      for (const f of [p.mainFrame(), ...p.frames().filter((x) => x.url().includes("ses.html"))]) {
        const l = f.getByText(text, { exact: true }).filter({ visible: true });
        if (await l.count().catch(() => 0)) {
          await l.last().click();
          await p.waitForTimeout(1_200);
          return;
        }
      }
      await p.waitForTimeout(500);
    }
    throw new Error(`OKX Wallet showed no "${text}" in 30 s`);
  };
  await p.waitForTimeout(2_000);
  await press("Import wallet");
  await press("Seed phrase or private key");
  await press("OK");
  await press("Private key");
  await ses().locator("textarea").first().click();
  await p.keyboard.type(key, { delay: 5 });
  await press("Confirm");
  await press("EVM-compatible networks");
  await press("Confirm");
  await press("Password");
  await press("Next");
  // one password for both fields (HB6-5): made once, where each field took its own from the clock, and two fields filled
  // across a ten-second boundary on the busy PC differed, so Confirm stayed disabled
  const pw = ses().locator("input");
  const password = `lingxi-okx-${Date.now()}`.slice(0, 20) + "A!";
  for (let k = 0; k < (await pw.count()); k++) await pw.nth(k).fill(password);
  await shot(p, "okx-01-password");
  await press("Confirm");
  await p.waitForTimeout(4_000);
  const terms = p.getByText("I understand", { exact: true });
  if (await terms.count()) await terms.click();
  await shot(p, "okx-02-imported");
  return p;
}

let game: Started | null = null;

test.use({ trace: "off" });

test.describe("journey 39: two wallets in one browser", () => {
  test.skip(!!process.env.LINGXI_PLAY_SITE || !OKX_EXT, "the fork, with OKX Wallet unpacked at LINGXI_OKX_EXT");

  test.afterAll(() => {
    save();
    if (game) stop(game);
  });

  test("the game asks which wallet, and asks only the one chosen", async ({ run }) => {
    test.setTimeout(40 * 60_000);
    mkdirSync(join(OUT, "pictures"), { recursive: true });
    const fork = await forkOf(run);
    await fork.plain(RABBY.address);
    await fork.setOkb(RABBY.address, 10n ** 19n);
    const shot = async (p: Page, name: string) => {
      await p.screenshot({ path: join(OUT, "pictures", `${name}.png`) }).catch(() => {});
    };

    const vite = join(__dirname, "..", "..", "apps", "web", "node_modules", "vite", "bin", "vite.js");
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      LINGXI_E2E: "1",
      LINGXI_VITE_CACHE: join(run.dir, "j39", "vite-cache"),
      VITE_CHAIN: "rehearsal",
      VITE_RPC: run.fork.rpc,
      VITE_API_URL: run.api,
      VITE_LIVE_URL: `${run.api.replace("http", "ws")}/live`,
    };
    delete env.VITE_DEV_KEY;
    game = start(
      "j39-game",
      process.execPath,
      [vite, "--port", String(RABBY_GAME_PORT), "--strictPort", "--host", "localhost"],
      { cwd: join(__dirname, "..", "..", "apps", "web"), env, log: join(run.dir, "j39-game.log") },
    );
    const url = `http://localhost:${RABBY_GAME_PORT}`;
    await waitFor("the wallet game", () => answers(`${url}/play.html`), 120_000, game.log);

    const ctx = await chromium.launchPersistentContext(join(run.dir, "j39", `profile-${Date.now()}`), {
      headless: false,
      viewport: { width: 1280, height: 800 },
      args: [`--disable-extensions-except=${RABBY_EXT},${OKX_EXT}`, `--load-extension=${RABBY_EXT},${OKX_EXT}`],
    });
    const ids = await idsOf(ctx);
    // Rabby's id is the one whose manifest names Rabby; the other is OKX Wallet's
    let rid = "";
    for (const i of ids) {
      const probe = await ctx.newPage();
      await probe.goto(`chrome-extension://${i}/manifest.json`).catch(() => {});
      const m = await probe
        .locator("body")
        .innerText()
        .catch(() => "");
      await probe.close();
      if (/Rabby/i.test(m)) rid = i;
    }
    const oid = ids.find((i) => i !== rid) ?? "";
    evidence.notes.push(`extensions: Rabby ${rid}, OKX Wallet ${oid}`);
    if (!rid || !oid) throw new Error(`two wallets were not both loaded: ${ids.join(", ")}`);

    await setUpOkx(ctx, toHex(OKX.getHdKey().privateKey!), shot);
    await setUpRabby(ctx, rid, {
      key: toHex(RABBY.getHdKey().privateKey!),
      addressStart: RABBY.address.slice(0, 8),
      rpc: run.fork.rpc,
      shot,
    });
    for (const x of ctx.pages()) if (x.url().startsWith("chrome-extension://")) await x.close().catch(() => {});

    /** a wallet's prompt opened within `ms`: Rabby's notification page, or any page of OKX Wallet */
    const promptOf = async (which: "rabby" | "okx", ms: number) => {
      const id = which === "rabby" ? rid : oid;
      if (which === "rabby") return nextPopup(ctx, id, ms);
      const until = Date.now() + ms;
      while (Date.now() < until) {
        const p = ctx.pages().find((x) => !x.isClosed() && x.url().startsWith(`chrome-extension://${id}/`));
        if (p) return p;
        await new Promise((r) => setTimeout(r, 400));
      }
      return null;
    };

    const page = await ctx.newPage();
    page.on("console", (m) => m.type() === "error" && evidence.errors.push(`${page.url()}: ${m.text().slice(0, 240)}`));
    page.on("pageerror", (e) => evidence.errors.push(`${page.url()}: ${e.message.slice(0, 240)}`));
    await page.addInitScript(
      `if (location.protocol.startsWith("http")) { localStorage.setItem('lingxi.reveal.v1','1'); localStorage.setItem('lingxi.lang','en'); }`,
    );
    await page.goto(`${url}/play.html`);
    await page.locator(".hatch").first().waitFor({ timeout: 120_000 });
    await page.locator("div[data-prerender]").waitFor({ state: "detached", timeout: 60_000 });
    await page.fill("#pet-name", "Kiri");
    await page.click(".hatch-go");
    await page.locator(".stage").waitFor({ timeout: 60_000 });
    await page.waitForTimeout(1_200);
    await dismiss(page);

    const choice = page.locator(".wallet-modal");
    /** presses Keep with the wallet and returns the words the X Layer card shows after the prompt is turned down */
    const keepAndRefuse = async (label: string, expectChoice: boolean, pick: RegExp | null, which: "rabby" | "okx") => {
      await page.keyboard.press("Escape");
      await sheet(page, "me");
      await (await reach(page, ".chainpanel.onchain [data-hint=keep]")).click();
      if (expectChoice) {
        const asked = await choice.waitFor({ timeout: 30_000 }).then(
          () => true,
          () => false,
        );
        const names = asked ? await choice.locator(".wallet-pick").allInnerTexts() : [];
        await shot(page, `${label}-choice`);
        check(`${label}: the game asks which wallet, naming both`, asked && names.length === 2, names.join(" | "));
        check(
          `${label}: no wallet is asked before the choice`,
          !(await promptOf("rabby", 1)) && !(await promptOf("okx", 1)),
        );
        if (pick) await choice.locator(".wallet-pick", { hasText: pick }).click();
      } else {
        await page.waitForTimeout(2_000);
        check(`${label}: the choice is kept, no question`, (await choice.count()) === 0);
      }
      const other = which === "rabby" ? "okx" : "rabby";
      const prompt = await promptOf(which, 60_000);
      check(`${label}: ${which === "rabby" ? "Rabby" : "OKX Wallet"} is asked`, !!prompt, prompt?.url());
      if (prompt) {
        await prompt.waitForTimeout(3_000);
        await shot(prompt, `${label}-prompt`);
        evidence.notes.push(`${label} prompt: ${(await popupText(prompt)).slice(0, 300)}`);
      }
      check(`${label}: the other wallet is not asked`, !(await promptOf(other, 3_000)));
      if (prompt) {
        if (which === "rabby") await pressCancel(prompt);
        else {
          const no = prompt
            .getByText(/^(Cancel|Reject)$/)
            .filter({ visible: true })
            .first();
          if (await no.count()) await no.click();
          else await prompt.close();
        }
      }
      await page.waitForTimeout(4_000);
      const said = (
        await page
          .locator(".chainpanel.onchain")
          .first()
          .innerText()
          .catch(() => "")
      ).replace(/\s+/g, " ");
      await shot(page, `${label}-after`);
      check(
        `${label}: turned down, the game says nothing was signed`,
        /Nothing was signed/i.test(said),
        said.slice(0, 400),
      );
      check(
        `${label}: no second prompt from either wallet`,
        !(await promptOf("rabby", 3_000)) && !(await promptOf("okx", 1)),
      );
    };

    await keepAndRefuse("w12-rabby", true, /Rabby/i, "rabby");
    await keepAndRefuse("w12-rabby-again", false, null, "rabby");
    // the device's choice forgotten, as a player clearing it would leave it: asked again, OKX Wallet chosen
    await page.evaluate(() => localStorage.removeItem("lingxi.wallet.v1"));
    await page.reload();
    await page.locator(".stage").waitFor({ timeout: 60_000 });
    await dismiss(page);
    await keepAndRefuse("w12-okx", true, /OKX/i, "okx");

    save();
    await ctx.close().catch(() => {});
    expect
      .soft(
        evidence.checks.filter((c) => !c.ok),
        "every check held",
      )
      .toEqual([]);
    expect.soft(evidence.errors, "no console or page errors").toEqual([]);
  });
});
