/**
 * Journey 32, founder eggs with a real wallet (BUILD-STATUS 402, done checks 1, 2, 7 and 9; QA_MASTER_GUIDE Parts 7
 * and 10). FounderEggs and FounderLook are deployed on the suite's fork with the sale open (helpers/founders.ts), and the
 * game is served twice without a built-in key, as a player gets it (two origins, two devices' saves, one Rabby).
 *
 * As a player, with Rabby (a throwaway key, test account 5, funded only on the fork):
 *   - the first purchase is turned down in Rabby: the game says nothing was signed, and nothing is taken;
 *   - one egg is bought: Rabby's popup is photographed before it is confirmed and must say X Layer, FounderEggs and
 *     exactly 0.1 OKB, its raw transaction must be `buy`; then the chain is read back and the receipt decoded (Bought);
 *   - a pet is hatched from the egg (FounderEggs.hatch, no OKB), read back (Founded, numberOf, petOfEgg, egg burned);
 *   - on the second device a second egg is bought, a pet kept the ordinary way (PetRegistry), then crowned
 *     (FounderEggs.crown, no OKB), read back the same way;
 *   - a third egg for the wallet is not offered.
 * The buy, the hatch from an egg and the crowning are recorded frame by frame (helpers/frames.ts) and each frame is
 * checked for what a person would see wrong.
 *
 * Then the founder screens as pictures, with the games' built-in keys: 390x844 and 1440x900, English and Chinese,
 * light and dark: the sale card, the confirm screens, the home notice, the Pet page row, the shop card, the proof page,
 * founders.html and the Clearing's plaque. Evidence goes to qa/play/<today>/founders.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type BrowserContext, type Page } from "@playwright/test";
import {
  type Address,
  type Hash,
  decodeFunctionData,
  formatEther,
  hexToString,
  parseEventLogs,
  toFunctionSelector,
  toHex,
} from "viem";
import { founderEggsAbi } from "../../packages/chain/src/founderEggsAbi";
import { founderLookAbi } from "../../packages/chain/src/founderLookAbi";
import { petRegistryAbi } from "../../packages/chain/src/registryAbi";
import { testAccount } from "../harness/run";
import { start, stop, waitFor, answers, type Started } from "../harness/procs";
import { dismiss, expect, sheet } from "../fixtures";
import { type Founders, startFounders } from "../helpers/founders";
import { MomentRecorder, type Moment } from "../helpers/frames";
import { layoutProblems, type LayoutProblem } from "../helpers/layout";
import {
  WALLET_VIEWPORT,
  isDefaultLook,
  launchRabby,
  nextPopup,
  popupText,
  pressCancel,
  pressMain,
  rawClick,
  rabbyMentions,
  rabbySays,
  readAlerts,
  setUpRabby,
  walletLook,
  walletLookName,
} from "../helpers/rabby";
import { onTheGreen } from "../helpers/village";
import { test } from "./play";

/** the look the wallet journey is played in (LINGXI_RABBY_LOOK, helpers/rabby.ts); the default keeps its first folder */
const LOOK = walletLook();
const DAY = join(__dirname, "..", "..", "..", "qa", "play", new Date().toISOString().slice(0, 10));
const OUT = isDefaultLook(LOOK) ? join(DAY, "founders") : join(DAY, "rabby-looks", `founders-${walletLookName(LOOK)}`);
/** the game's words in the look's language */
const W = (en: string, zh: string) => (LOOK.lang === "zh" ? zh : en);
/** the pets' names as a player of that language gives them */
const DAWN = W("Dawn", "晨光");
const EMBER = W("Ember", "小焰");
const ACCOUNT = testAccount(5);
const ME = ACCOUNT.address;
const KEY = toHex(ACCOUNT.getHdKey().privateKey!);
const PORTS = [5260, 5261] as const;
const PRICE = 10n ** 17n;
/** the gas limit set in Rabby for FounderEggs calls (the fork measured buy 145,489, hatch 256,347, crown 91,829) */
const GAS_LIMIT = 600_000n;
const short = (a: string) => `${a.slice(0, 8)}...${a.slice(-6)}`.toLowerCase();

let f: Founders;
const games: Array<Started & { child?: import("node:child_process").ChildProcess }> = [];
/** everything the chain and Rabby said, written as evidence */
const evidence: {
  look: string;
  popups: unknown[];
  chain: unknown[];
  moments: Moment[];
  errors: string[];
  notes: string[];
  layout: Array<{ shot: string; problems: LayoutProblem[] }>;
} = {
  look: walletLookName(LOOK),
  layout: [],
  popups: [],
  chain: [],
  moments: [],
  errors: [],
  notes: [],
};
/**
 * The founder pictures as the chain draws them on the fork, written so the dawn palettes can be judged before
 * FounderLook's art is frozen: each founder's tokenURI through the registry, as any wallet or market reads it, and its
 * picture in each of the three lines (gentle, bold, curious) at its own stage and grown up, plus the dawn shell (stage
 * 0), drawn by the registry's renderer and by mainnet's FounderLook at its mainnet address (the fork carries mainnet's
 * state, so its palettes are mainnet's). The palettes of both are read and compared. SVGs and PNG renders go to
 * <OUT>/founder-pictures.
 */
async function founderPictures(ctx: BrowserContext, pets: bigint[], runDir: string): Promise<void> {
  const dir = join(OUT, "founder-pictures");
  mkdirSync(dir, { recursive: true });
  const fork = JSON.parse(readFileSync(join(runDir, "founders", "deployment.json"), "utf8")) as { registry: Address };
  const mainnet = JSON.parse(
    readFileSync(join(__dirname, "..", "..", "packages", "chain", "deployments", "xlayer.json"), "utf8"),
  ) as { registry: Address; founderLook?: Address };
  const renderer = await f.pub.readContract({ address: fork.registry, abi: petRegistryAbi, functionName: "renderer" });
  const looks: Array<{ who: string; at: Address }> = [{ who: "registry-renderer", at: renderer }];
  if (mainnet.founderLook && mainnet.founderLook.toLowerCase() !== renderer.toLowerCase()) {
    const code = await f.pub.getCode({ address: mainnet.founderLook });
    if (code && code !== "0x") looks.push({ who: "mainnet-founderlook", at: mainnet.founderLook });
    else evidence.notes.push(`mainnet FounderLook ${mainnet.founderLook} has no code on the fork`);
  }
  const palettes: Record<string, unknown> = {};
  for (const l of looks) {
    const pal = [];
    for (let i = 0n; i < 4n; i++)
      pal.push(await f.pub.readContract({ address: l.at, abi: founderLookAbi, functionName: "palette", args: [i] }));
    const frozen = await f.pub.readContract({ address: l.at, abi: founderLookAbi, functionName: "artFrozen" });
    palettes[l.who] = { address: l.at, artFrozen: frozen, palettes: pal };
  }
  const same =
    looks.length > 1 &&
    JSON.stringify((palettes[looks[0]!.who] as { palettes: unknown }).palettes) ===
      JSON.stringify((palettes[looks[1]!.who] as { palettes: unknown }).palettes);
  const files: string[] = [];
  const write = (name: string, svg: string) => {
    writeFileSync(join(dir, `${name}.svg`), svg);
    files.push(name);
  };
  const LINES = ["gentle", "bold", "curious"] as const;
  for (const pet of pets) {
    if (!pet) continue;
    // as a wallet reads it: the registry's tokenURI, its JSON and its picture
    const uri = await f.pub.readContract({
      address: fork.registry,
      abi: petRegistryAbi,
      functionName: "tokenURI",
      args: [pet],
    });
    const json = JSON.parse(Buffer.from(uri.split(",")[1]!, "base64").toString("utf8")) as {
      name: string;
      image: string;
      attributes: unknown;
    };
    writeFileSync(join(dir, `pet-${pet}-tokenURI.json`), JSON.stringify(json, null, 2));
    write(`pet-${pet}-tokenURI`, Buffer.from(json.image.split(",")[1]!, "base64").toString("utf8"));
    const { state } = await f.pub.readContract({
      address: fork.registry,
      abi: petRegistryAbi,
      functionName: "pet",
      args: [pet],
    });
    const stage = Number((state >> 148n) & 7n);
    const ownLine = Number((state >> 152n) & 3n);
    evidence.notes.push(`founder pet ${pet}: "${json.name}", line ${LINES[ownLine] ?? ownLine}, stage ${stage}`);
    // the same state in each line, at its own stage and grown up, and as an egg (the dawn shell)
    const withLook = (line: number, st: number) =>
      (state & ~((3n << 152n) | (7n << 148n))) | (BigInt(line) << 152n) | (BigInt(st) << 148n);
    for (const l of looks) {
      for (const st of [...new Set([stage, 4])])
        for (const [line, lineName] of LINES.entries()) {
          const svg = await f.pub.readContract({
            address: l.at,
            abi: founderLookAbi,
            functionName: "founderSvgOf",
            args: [withLook(line, st)],
          });
          write(`pet-${pet}-${l.who}-${lineName}-stage${st}`, hexToString(svg));
        }
      const shell = await f.pub.readContract({
        address: l.at,
        abi: founderLookAbi,
        functionName: "founderSvgOf",
        args: [withLook(ownLine, 0)],
      });
      write(`pet-${pet}-${l.who}-shell`, hexToString(shell));
    }
  }
  // the PNG renders: each SVG drawn by the browser at 384 px on the game's paper colour
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 400, height: 400 });
  for (const name of files) {
    const svg = readFileSync(join(dir, `${name}.svg`), "utf8");
    await page.setContent(
      `<body style="margin:0;background:#f6efe2;display:grid;place-items:center;height:400px"><img style="width:384px;height:384px;image-rendering:pixelated" src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}"></body>`,
    );
    await page.waitForFunction(() => (document.querySelector("img") as HTMLImageElement).complete);
    const drawn = await page.evaluate(() => (document.querySelector("img") as HTMLImageElement).naturalWidth > 0);
    if (!drawn) evidence.notes.push(`${name}.svg did not draw in the browser`);
    await page.screenshot({ path: join(dir, `${name}.png`) });
  }
  await page.close();
  writeFileSync(
    join(dir, "palettes.json"),
    JSON.stringify(
      { palettes, sameOnBoth: same, pictures: files },
      (_, v) => (typeof v === "bigint" ? v.toString() : v),
      2,
    ),
  );
  evidence.notes.push(
    `founder pictures: ${files.length} SVGs and PNGs; drawn by ${looks.map((l) => `${l.who} ${l.at}`).join(" and ")}; palettes ${looks.length > 1 ? (same ? "the same on both" : "DIFFER between them") : "read from one"}`,
  );
  expect(existsSync(join(dir, "palettes.json"))).toBe(true);
}

const save = () =>
  writeFileSync(
    join(OUT, "evidence.json"),
    JSON.stringify(evidence, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2),
  );

test.describe("journey 32: founder eggs with a real wallet", () => {
  // the pictures and the wallet journey are independent: a failure in one does not skip the other
  test.describe.configure({ mode: "default" });
  test.skip(!!process.env.LINGXI_PLAY_SITE, "the fork only: a wallet extension pays gas");

  test.beforeAll(async ({ run }) => {
    test.setTimeout(40 * 60_000);
    mkdirSync(OUT, { recursive: true });
    f = await startFounders(run, { wallets: [0, 1], origins: PORTS.map((p) => `http://localhost:${p}`) });
    // the wallet: a test account no server or game signs with, funded only on this fork, a plain wallet (no code)
    await f.pub.request({ method: "anvil_setCode" as never, params: [ME, "0x"] as never });
    await f.pub.request({ method: "anvil_setBalance" as never, params: [ME, toHex(10n * 10n ** 18n)] as never });
    const vite = join(__dirname, "..", "..", "apps", "web", "node_modules", "vite", "bin", "vite.js");
    for (const port of PORTS) {
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        LINGXI_E2E: "1",
        LINGXI_VITE_CACHE: join(run.dir, "founders", `vite-cache-wallet-${port}`),
        VITE_CHAIN: "rehearsal",
        VITE_RPC: run.fork.rpc,
        VITE_API_URL: f.api,
        VITE_LIVE_URL: `${f.api.replace("http", "ws")}/live`,
        VITE_FOUNDER_EGGS: f.eggs,
        VITE_FOUNDER_LOOK: f.look,
        VITE_FOUNDER_EGGS_BLOCK: String(f.block),
      };
      // no built-in key: the wallet is the extension's
      delete env.VITE_DEV_KEY;
      const g = start(
        `wallet-game-${port}`,
        process.execPath,
        [vite, "--port", String(port), "--strictPort", "--host", "localhost"],
        {
          cwd: join(__dirname, "..", "..", "apps", "web"),
          env,
          log: join(run.dir, "founders", `wallet-game-${port}.log`),
        },
      );
      games.push(g);
      await waitFor(`the wallet game on ${port}`, () => answers(`http://localhost:${port}/play.html`), 120_000, g.log);
    }
  });

  test.afterAll(async () => {
    save();
    for (const g of games) stop(g);
    for (const p of [...(f?.procs ?? [])].reverse()) stop(p);
  });

  test("the founder screens as pictures: two sizes, both languages, light and dark", async ({ browser }) => {
    test.skip(!isDefaultLook(LOOK), "the founder pictures are taken in all eight looks by the default run");
    test.setTimeout(60 * 60_000);
    const dir = join(OUT, "pictures");
    mkdirSync(dir, { recursive: true });
    const looks = [
      { lang: "en", scheme: "light" },
      { lang: "en", scheme: "dark" },
      { lang: "zh", scheme: "light" },
      { lang: "zh", scheme: "dark" },
    ] as const;
    type L = (typeof looks)[number];
    const sizes = [
      { size: "phone", viewport: { width: 390, height: 844 }, web: f.web[0]!, way: "hatch" },
      { size: "desktop", viewport: { width: 1440, height: 900 }, web: f.web[1]!, way: "keep" },
    ] as const;
    const errors: string[] = [];

    for (const s of sizes) {
      const ctx: BrowserContext = await browser.newContext({ viewport: s.viewport });
      await ctx.addInitScript(
        `if (location.protocol.startsWith("http")) { localStorage.setItem('lingxi.reveal.v1','1'); if (!localStorage.getItem('lingxi.badges.v1')) localStorage.setItem('lingxi.badges.v1', JSON.stringify({ pets: 1, care: 60, feed: 31, play: 31, clean: 21, petting: 51, rooms: 1, rooms_seen: [65] })); }`,
      );
      ctx.on("page", (p) => {
        p.on("console", (m) => m.type() === "error" && errors.push(`${s.size} ${p.url()}: ${m.text().slice(0, 240)}`));
        p.on("pageerror", (e) => errors.push(`${s.size} ${p.url()}: ${e.message.slice(0, 240)}`));
      });
      const page = await ctx.newPage();
      const pic = async (l: L, what: string, full = false) => {
        // a whole page is pictured with every section laid out, as a reader scrolling to it sees it (play.ts, H12)
        const lay = full ? await page.addStyleTag({ content: "*{content-visibility:visible !important}" }) : null;
        await page.screenshot({ path: join(dir, `${s.size}-${l.scheme}-${l.lang}-${what}.png`), fullPage: full });
        if (lay) await lay.evaluate((el) => (el as Element).remove());
      };
      const look = async (l: L, url: string) => {
        await page.emulateMedia({ colorScheme: l.scheme });
        await page.goto(url);
        await page.evaluate((lang) => localStorage.setItem("lingxi.lang", lang), l.lang);
        await page.reload();
      };
      const toHatchScreen = async (l: L) => {
        await look(l, `${s.web}/play.html`);
        await page.locator(".hatch").first().waitFor({ timeout: 120_000 });
        await page.locator(".founder-card .founder-terms").waitFor({ timeout: 120_000 });
        await page.waitForTimeout(800);
      };
      const toHome = async (l: L) => {
        await look(l, `${s.web}/play.html`);
        await page.locator(".stage").waitFor({ timeout: 120_000 });
        await page.waitForTimeout(1_200);
        await dismiss(page);
      };

      // the sale card before anything is bought
      for (const l of looks) {
        await toHatchScreen(l);
        await pic(l, "01-card");
        await page
          .locator(".founder-card")
          .screenshot({ path: join(dir, `${s.size}-${l.scheme}-${l.lang}-01b-card-only.png`) });
      }
      // two eggs, bought with the game's built-in key
      await toHatchScreen(looks[0]);
      await page.locator(".founder-qty button", { hasText: "2" }).click();
      await page.locator(".founder-buy .btn.primary").click();
      await expect(page.locator(".founder-note.ok")).toContainText(/#\d+ and #\d+/, { timeout: 300_000 });
      await pic(looks[0], "02-bought");

      // the fourth choice and the hatch confirm screen, in every look (turned down: "Not now")
      for (const l of looks) {
        await toHatchScreen(l);
        if (!(await page.locator(".founder-choice").count())) {
          await page.locator(".founder-held .link").click();
          await page.locator(".founder-choice").waitFor({ timeout: 60_000 });
        }
        await pic(l, "03-card-holding");
        await page.locator(".founder-choice").click();
        await page.fill("#pet-name", l.lang === "zh" ? "晨光" : "Dawn");
        await pic(l, "04-fourth-choice");
        await page.click(".hatch-go");
        await page.locator(".founder-confirm").waitFor();
        await page.waitForTimeout(600);
        await pic(l, "05-hatch-confirm");
        if (s.way === "keep" || l !== looks[3]) {
          await page.locator(".founder-confirm .btn").first().click();
          await expect(page.locator(".founder-confirm")).toHaveCount(0);
        }
      }
      let petId = "";
      if (s.way === "hatch") {
        // the last look goes on: the hatch from the egg, and the home notice while it is kept and when it is done
        const l = looks[3];
        await page.locator(".founder-confirm .btn.primary").click();
        await page.locator(".stage").waitFor({ timeout: 60_000 });
        await page.locator(".founder-task").waitFor({ timeout: 60_000 });
        await pic(l, "06-home-notice-working");
        await expect(page.locator(".founder-task")).toContainText(/创始 #\d+/, { timeout: 300_000 });
        await pic(l, "07-home-notice-done");
      } else {
        // an ordinary hatch, then "Keep as a founder" from the Pet page: its confirm in every look, then kept
        await page.locator(".founder-choice").click();
        await page.fill("#pet-name", "Ember");
        await page.click(".hatch-go");
        await page.locator(".stage").waitFor({ timeout: 60_000 });
        await page.waitForTimeout(1_200);
        await dismiss(page);
        // the keep itself in the last of these, so the other looks still find the row offering it
        for (const l of [...looks.slice(1), looks[0]]) {
          await toHome(l);
          await sheet(page, "me");
          // after a reload the game asks to check the wallet again before offering its egg (F4)
          await page.locator(".founder-row, .founder-check").first().waitFor({ timeout: 60_000 });
          const recheck = page.locator(".founder-check .link");
          if (await recheck.isVisible().catch(() => false)) await recheck.click();
          const row = page.locator(".founder-row").first();
          await row.waitFor({ timeout: 60_000 });
          await row.scrollIntoViewIfNeeded();
          await pic(l, "06-keep-row");
          await row.locator(".btn.primary").click();
          await page.locator(".founder-confirm").waitFor();
          await page.waitForTimeout(600);
          await pic(l, "07-keep-confirm");
          if (l !== looks[0]) await page.locator(".founder-confirm .btn").first().click();
          else {
            await page.locator(".founder-confirm .btn.primary").click();
            await expect(page.locator(".founder-row b", { hasText: /Founder #\d+ \/ 419/ })).toBeVisible({
              timeout: 300_000,
            });
            await pic(l, "07b-kept-as-founder");
          }
        }
      }
      petId = await page.evaluate(
        () =>
          Object.values(
            JSON.parse(localStorage.getItem("lingxi.chain.v2") ?? "{}") as Record<string, { petId?: string }>,
          ).find((r) => r?.petId)?.petId ?? "",
      );
      // the Pet page's number row and the shop's card, the proof page, the wall and the Clearing's plaque, in every look
      // the wall is the server's index, 20 blocks behind the head; the fork makes a block only for a transaction
      const want = s.way === "hatch" ? 1 : 2;
      const t0 = Date.now();
      // the wall is a heavy read limited to 30 a minute for each caller (readLimits.ts), and the pages call from this
      // same machine: it is asked every 5 s, and the minute is let pass before the pages read it (as helpers/plan47.ts)
      await waitFor(
        `the wall to list ${want} founder(s)`,
        async () => {
          await new Promise((r) => setTimeout(r, 5_000));
          await f.pub.request({ method: "anvil_mine" as never, params: ["0x19"] as never });
          const w = (await (await fetch(`${f.api}/api/founders`)).json()) as { founders?: unknown[] };
          return (w.founders?.length ?? 0) >= want;
        },
        900_000,
      );
      await new Promise((r) => setTimeout(r, Math.max(0, 61_000 - (Date.now() - t0))));
      evidence.notes.push(
        `${s.size}: the wall listed ${want} founder(s) ${Math.round((Date.now() - t0) / 1000)} s after the use`,
      );
      for (const l of looks) {
        await toHome(l);
        await sheet(page, "me");
        const row = page.locator(".founder-row", { hasText: /Founder #|创始 #/ }).first();
        await row.waitFor({ timeout: 120_000 });
        await row.scrollIntoViewIfNeeded();
        await pic(l, "08-pet-page-row");
        const shop = page.locator(".founder-card.founder-shop");
        if (await shop.count()) {
          await shop.scrollIntoViewIfNeeded();
          await pic(l, "09-shop-card");
        }
        await page.goto(`${s.web}/verify.html#${petId}`);
        await expect(page.getByTestId("founder-number")).toBeVisible({ timeout: 120_000 });
        await page.locator(".v-picture .v-ok").waitFor({ timeout: 120_000 });
        await pic(l, "10-proof", true);
        await page.goto(`${s.web}/founders.html`);
        await page.locator(".fw-card").first().waitFor({ timeout: 180_000 });
        await page.waitForTimeout(800);
        await pic(l, "11-founders-wall", true);
        await toHome(l);
        await onTheGreen(page, dismiss);
        const plaque = page.getByRole("button", { name: /Founders' wall|创始者名录/ }).first();
        await plaque.waitFor({ timeout: 60_000 });
        await pic(l, "12-clearing-plaque");
        const [tab] = await Promise.all([ctx.waitForEvent("page"), plaque.click()]);
        await tab.waitForLoadState();
        expect(tab.url()).toContain("founders.html");
        await tab.close();
        // home again for the next look
        await page.evaluate(() => {
          const w = JSON.parse(localStorage.getItem("lingxi.world.v1")!) as { room: number };
          w.room = 65;
          localStorage.setItem("lingxi.world.v1", JSON.stringify(w));
        });
      }
      await ctx.close();
    }
    evidence.errors.push(...errors);
    save();
    expect.soft(errors, "no console or page errors on the founder screens").toEqual([]);
  });

  test("buy, hatch from an egg and crown with Rabby; every popup checked, every outcome read from the chain", async ({
    run,
  }) => {
    test.setTimeout(60 * 60_000);
    const dir = join(OUT, "rabby");
    mkdirSync(dir, { recursive: true });
    /**
     * A screen kept: Rabby's own pages as they are; a game page also measured for what a person would call broken at
     * this size and scheme (helpers/layout.ts), the problems written beside the picture's name.
     */
    const shot = async (page: Page, name: string) => {
      await page.screenshot({ path: join(dir, `${name}.png`) }).catch(() => {});
      if (page.url().startsWith("http")) {
        const problems = await layoutProblems(page).catch(() => []);
        evidence.layout.push({ shot: name, problems });
      }
    };
    const { ctx, id } = await launchRabby(join(run.dir, "founders", `rabby-profile-${walletLookName(LOOK)}`), LOOK);
    const watch = (p: Page) => {
      p.on("console", (m) => m.type() === "error" && evidence.errors.push(`${p.url()}: ${m.text().slice(0, 240)}`));
      p.on("pageerror", (e) => evidence.errors.push(`${p.url()}: ${e.message.slice(0, 240)}`));
    };
    try {
      await setUpRabby(ctx, id, { key: KEY, addressStart: ME.slice(0, 8), rpc: run.fork.rpc, shot });

      /**
       * When an outcome does not arrive: what the fork holds that it has not mined (anvil's pool, with each transaction's
       * nonce and fee), the latest block's base fee and the wallet's nonce, so a stuck transaction is explained rather than
       * guessed at.
       */
      const whyNotMined = async (label: string) => {
        const [pool, block, nonce] = await Promise.all([
          f.pub.request({ method: "txpool_content" as never, params: [] as never }).catch((e: Error) => e.message),
          f.pub.getBlock(),
          f.pub.getTransactionCount({ address: ME }),
        ]);
        const said = { label, pool, baseFeePerGas: block.baseFeePerGas, head: block.number, walletNonce: nonce };
        evidence.chain.push(said);
        save();
        return said;
      };
      const chainNow = async (label: string) => {
        const [eggsOwned, boughtBy, sold, held, wallet] = await Promise.all([
          f.pub.readContract({ address: f.eggs, abi: founderEggsAbi, functionName: "balanceOf", args: [ME] }),
          f.pub.readContract({ address: f.eggs, abi: founderEggsAbi, functionName: "boughtBy", args: [ME] }),
          f.pub.readContract({ address: f.eggs, abi: founderEggsAbi, functionName: "sold" }),
          f.pub.getBalance({ address: f.eggs }),
          f.pub.getBalance({ address: ME }),
        ]);
        const s = {
          label,
          eggsOwned,
          boughtBy,
          sold,
          contractOkb: formatEther(held),
          held,
          walletOkb: formatEther(wallet),
          wallet,
        };
        evidence.chain.push(s);
        return s;
      };
      /** every FounderEggs transaction since `from`: receipt, call and events, decoded */
      const decodedSince = async (from: bigint) => {
        const logs = await f.pub.getLogs({ address: f.eggs, fromBlock: from });
        const out = [];
        for (const hash of [...new Set(logs.map((l) => l.transactionHash))] as Hash[]) {
          const [rc, tx] = await Promise.all([f.pub.getTransactionReceipt({ hash }), f.pub.getTransaction({ hash })]);
          const call = decodeFunctionData({ abi: founderEggsAbi, data: tx.input });
          const events = parseEventLogs({ abi: founderEggsAbi, logs: rc.logs }).map((e) => ({
            event: e.eventName,
            args: e.args,
          }));
          out.push({
            hash,
            status: rc.status,
            from: tx.from,
            to: tx.to,
            value: tx.value,
            call: call.functionName,
            args: call.args,
            events,
            gasLimit: tx.gas,
            gasUsed: rc.gasUsed,
          });
        }
        evidence.chain.push({ decoded: out });
        return out;
      };

      type Want = { to: Address; fn: "buy" | "hatch" | "crown" | "registry"; value: bigint };
      /**
       * The popups one action opens, each photographed before anything is pressed: a connection is accepted (its
       * alert read first), the transaction checked against what the game promised and then confirmed or turned down.
       * Further transactions the action asks for are photographed, recorded and confirmed.
       */
      const walletAsks = async (label: string, want: Want, decide: "confirm" | "reject") => {
        let checked = false;
        for (let n = 1; n <= 6; n++) {
          const popup = await nextPopup(ctx, id, checked ? 25_000 : 120_000);
          if (!popup) break;
          await popup.waitForTimeout(4_000);
          const text = await popupText(popup);
          await shot(popup, `${label}-popup-${n}`);
          const isTx = rabbyMentions(
            "Interact contract",
            "Simulation Results",
            "Unknown Signature Type",
            "Contract Call",
          ).test(text);
          if (!isTx) {
            evidence.popups.push({ label, n, kind: "other", text: text.slice(0, 400) });
            if (await readAlerts(popup)) await shot(popup, `${label}-popup-${n}-alert-read`);
            await pressMain(popup);
            continue;
          }
          const first = !checked;
          checked = true;
          // what the player signs: Rabby's raw transaction, read from its own "View Raw"
          let raw = "";
          const viewRaw = popup.getByText(rabbySays("View Raw")).first();
          if (await viewRaw.isVisible().catch(() => false)) {
            await viewRaw.click().catch(() => {});
            await popup.waitForTimeout(1_500);
            raw = (await popupText(popup)).slice(0, 4000);
            await shot(popup, `${label}-popup-${n}-raw`);
            await popup.keyboard.press("Escape").catch(() => {});
            const close = popup.locator(".ant-drawer-close, .ant-modal-close, [aria-label=Close]").first();
            if (await close.isVisible().catch(() => false)) await close.click().catch(() => {});
            await popup.waitForTimeout(800);
          }
          const rec = {
            label,
            n,
            kind: "transaction",
            want: { ...want, value: want.value.toString() },
            text: text.slice(0, 600),
            raw,
          };
          evidence.popups.push(rec);
          if (first) {
            const all = `${text} ${raw}`.toLowerCase();
            expect.soft(text, `${label}: Rabby names X Layer`).toMatch(/X Layer/);
            expect
              .soft(
                all,
                `${label}: the contract is ${want.fn === "registry" ? "PetRegistry" : "FounderEggs"} ${want.to}`,
              )
              .toContain(short(want.to));
            if (want.fn !== "registry") {
              const sel = toFunctionSelector(
                founderEggsAbi.find(
                  (x): x is Extract<(typeof founderEggsAbi)[number], { type: "function" }> =>
                    x.type === "function" && x.name === want.fn,
                )!,
              );
              expect.soft(all, `${label}: the call is FounderEggs.${want.fn} (${sel})`).toContain(sel.slice(2));
            }
            if (want.value > 0n) {
              expect
                .soft(text, `${label}: Rabby shows exactly ${formatEther(want.value)} OKB leaving`)
                // English Rabby writes "- 0.1 OKB"; Chinese Rabby "支付 OKB 0.1 OKB" (pay)
                .toMatch(new RegExp(`(-|支付\\s*OKB)\\s*${formatEther(want.value).replace(".", "\\.")}0*\\s*OKB`));
              expect.soft(all, `${label}: the raw value is ${toHex(want.value)}`).toContain(toHex(want.value).slice(2));
            } else {
              expect
                .soft(text, `${label}: no OKB leaves the wallet beyond gas`)
                .not.toMatch(/-\s*\d[\d.,]*\s*OKB|支付\s*OKB\s*(0?\.\d*[1-9]|[1-9])[\d.,]*\s*OKB/);
            }
          }
          if (decide === "reject" && first) {
            await pressCancel(popup);
            await shot(popup, `${label}-popup-${n}-after-cancel`);
            break;
          }
          await readAlerts(popup);
          // Rabby estimates X Layer gas on its own server against mainnet, where these contracts do not exist (they
          // are on the fork only): it proposes a plain transfer's limit, which runs out of gas (H12). The player's own
          // way round it: Advanced Settings, a gas limit, Confirm; the limit is read back from the chain afterwards
          if (first && want.fn !== "registry") await setGasLimit(popup, `${label}-popup-${n}`);
          for (let i = 0; i < 3 && !popup.isClosed(); i++) await pressMain(popup, 15);
        }
        expect(checked, `${label}: Rabby asked for a transaction`).toBe(true);
      };

      const setGasLimit = async (popup: Page, name: string) => {
        await popup.getByText(rabbySays("Advanced Settings")).first().click();
        const input = popup.locator("input.popup-input").first();
        await input.waitFor({ timeout: 10_000 });
        await input.click();
        await popup.keyboard.press("Control+A");
        await popup.keyboard.type(String(GAS_LIMIT), { delay: 20 });
        await shot(popup, `${name}-gas-limit`);
        const ok = popup
          .locator(".ant-drawer-content, .ant-modal-content")
          .getByRole("button", { name: rabbySays("Confirm") })
          .last();
        const box = await ok.boundingBox();
        if (box) await rawClick(popup, box);
        await popup.waitForTimeout(1_500);
        await shot(popup, `${name}-gas-set`);
      };

      const open = async (port: number) => {
        const page = await ctx.newPage();
        watch(page);
        await page.setViewportSize(WALLET_VIEWPORT[LOOK.size]);
        // English is chosen in the game; Chinese comes from the browser's language, as a new player's game chooses it
        await page.addInitScript(
          LOOK.lang === "en"
            ? `if (location.protocol.startsWith("http")) { localStorage.setItem('lingxi.reveal.v1','1'); localStorage.setItem('lingxi.lang','en'); }`
            : `if (location.protocol.startsWith("http")) { localStorage.setItem('lingxi.reveal.v1','1'); }`,
        );
        await page.goto(`http://localhost:${port}/play.html`);
        await page.locator(".hatch").first().waitFor({ timeout: 120_000 });
        await page.locator("div[data-prerender]").waitFor({ state: "detached", timeout: 60_000 });
        await page.locator(".founder-card .founder-terms").waitFor({ timeout: 120_000 });
        expect(await page.evaluate(() => document.documentElement.lang), "the game speaks the look's language").toMatch(
          LOOK.lang === "zh" ? /^zh/ : /^en/,
        );
        return page;
      };
      const record = async (page: Page, name: string, petName?: string) => {
        const r = new MomentRecorder(page, OUT, `moment-${name}`, { lang: LOOK.lang, name: petName });
        await r.start();
        return async () => {
          await page.waitForTimeout(2_000);
          const m = await r.stop();
          evidence.moments.push(m);
          save();
          return m;
        };
      };

      /** the pets made founders in this run: the one hatched from an egg, then the one crowned */
      const founderPets: bigint[] = [];

      // ---- device 1: a purchase turned down, then one egg bought -------------------------------------------------
      const page = await open(PORTS[0]);
      const card = page.locator(".founder-card");
      await expect(card).toContainText(W("0.1 OKB each", "每颗 0.1 OKB"));
      await shot(page, "10-card");
      const before = await chainNow("before");
      /** the egg numbers this wallet will get: the next ones sold (the pictures test may have bought some first) */
      const E1 = Number(before.sold) + 1;
      await test.step("the purchase turned down in Rabby: the game says so, and nothing is taken", async () => {
        await card.locator(".founder-buy .btn.primary").click();
        await walletAsks("11-buy-rejected", { to: f.eggs, fn: "buy", value: PRICE }, "reject");
        await expect(card.locator(".founder-note.bad")).toContainText(
          W("Nothing was signed, so nothing changed.", "没有签名，所以什么都没变。"),
          {
            timeout: 60_000,
          },
        );
        await shot(page, "12-buy-rejected");
        const after = await chainNow("after the rejected purchase");
        expect(after.held).toBe(before.held);
        expect(after.wallet, "not even gas: nothing was sent").toBe(before.wallet);
        expect(after.boughtBy).toBe(0n);
      });

      await test.step("one egg bought at the price shown, checked in Rabby, read back from the chain", async () => {
        const from = await f.pub.getBlockNumber();
        const done = await record(page, "buy");
        await card.locator(".founder-buy .btn.primary").click();
        await walletAsks("13-buy", { to: f.eggs, fn: "buy", value: PRICE }, "confirm");
        await expect(card.locator(".founder-note.ok")).toContainText(`#${E1}`, { timeout: 300_000 });
        await done();
        await shot(page, "14-bought");
        const after = await chainNow("after buying egg #1");
        expect(after.held - before.held, "the contract holds exactly 0.1 OKB more").toBe(PRICE);
        expect(after.eggsOwned).toBe(1n);
        expect(after.boughtBy).toBe(1n);
        expect(after.sold).toBe(before.sold + 1n);
        const [tx] = await decodedSince(from + 1n);
        expect(tx).toMatchObject({ status: "success", call: "buy", value: PRICE });
        expect(tx!.from.toLowerCase()).toBe(ME.toLowerCase());
        expect(tx!.events.find((e) => e.event === "Bought")?.args).toMatchObject({
          firstEgg: BigInt(E1),
          quantity: 1n,
          paid: PRICE,
        });
        await expect(card).toContainText(
          W(`${400 - Number(after.sold)} of 419 left`, `还剩 ${400 - Number(after.sold)} / 419`),
        );
      });

      await test.step("a pet hatched from egg #1 (FounderEggs.hatch, no OKB), read back from the chain", async () => {
        const from = await f.pub.getBlockNumber();
        const done = await record(page, "hatch-from-egg", DAWN);
        await page.locator(".founder-choice").click();
        // the field holds a suggested name: cleared first, then typed as a person types
        await page.locator("#pet-name").fill("");
        await page.locator("#pet-name").pressSequentially(DAWN, { delay: 40 });
        await expect(page.locator(".hatch-go")).toContainText(W(`from egg #${E1}`, `从创始蛋 #${E1} 孵化`));
        await page.click(".hatch-go");
        const confirm = page.locator(".founder-confirm");
        await expect(confirm).toContainText(W("cannot be undone", "不能退回"));
        await shot(page, "15-hatch-confirm");
        await confirm.locator(".btn.primary").click();
        await page.locator(".stage").waitFor({ timeout: 60_000 });
        // the home notice says "founder #1" for 8 s only: watched from before the wallet is answered
        const told = page
          .locator(".founder-task", { hasText: W(`founder #${E1}`, `创始 #${E1}`) })
          .waitFor({ timeout: 300_000 })
          .then(() => shot(page, "17-founder-1"));
        await walletAsks("16-hatch", { to: f.eggs, fn: "hatch", value: 0n }, "confirm");
        await told.catch(async (e: Error) => {
          await whyNotMined("the hatch's note did not come");
          await shot(page, "17-founder-1-not-told");
          throw e;
        });
        await done();
        const after = await chainNow("after hatching from egg #1");
        expect(after.eggsOwned, "the egg is burned").toBe(0n);
        await expect(
          f.pub.readContract({ address: f.eggs, abi: founderEggsAbi, functionName: "ownerOf", args: [BigInt(E1)] }),
        ).rejects.toThrow();
        const txs = await decodedSince(from + 1n);
        const hatch = txs.find((t) => t.call === "hatch");
        expect(hatch).toMatchObject({ status: "success", value: 0n });
        const founded = hatch!.events.find((e) => e.event === "Founded")!.args as {
          eggId: bigint;
          petId: bigint;
          owner: Address;
          hatched: boolean;
        };
        expect(founded).toMatchObject({ eggId: BigInt(E1), hatched: true });
        expect(founded.owner.toLowerCase()).toBe(ME.toLowerCase());
        expect(
          await f.pub.readContract({
            address: f.eggs,
            abi: founderEggsAbi,
            functionName: "numberOf",
            args: [founded.petId],
          }),
        ).toBe(BigInt(E1));
        expect(
          await f.pub.readContract({
            address: f.eggs,
            abi: founderEggsAbi,
            functionName: "petOfEgg",
            args: [BigInt(E1)],
          }),
        ).toBe(founded.petId);
        evidence.notes.push(`founder #${E1} is pet ${founded.petId}`);
        founderPets.push(founded.petId);
        await dismiss(page);
        await sheet(page, "me");
        await expect(page.locator(".founder-row").first()).toContainText(
          W(`Founder #${E1} / 419`, `创始 #${E1} / 419`),
        );
        await shot(page, "18-pet-page-founder-1");
      });

      // ---- device 2: a second egg, a pet kept the ordinary way, then crowned -------------------------------------
      const page2 = await open(PORTS[1]);
      const card2 = page2.locator(".founder-card");
      await test.step("a second egg, checked in Rabby, read back", async () => {
        const from = await f.pub.getBlockNumber();
        const was = await chainNow("before egg #2");
        await card2.locator(".founder-buy .btn.primary").click();
        await walletAsks("20-buy-2", { to: f.eggs, fn: "buy", value: PRICE }, "confirm");
        await expect(card2.locator(".founder-note.ok")).toContainText(`#${E1 + 1}`, { timeout: 300_000 });
        await shot(page2, "21-bought-2");
        const after = await chainNow("after buying egg #2");
        expect(after.held - was.held).toBe(PRICE);
        expect(after.boughtBy).toBe(2n);
        const [tx] = await decodedSince(from + 1n);
        expect(tx).toMatchObject({ status: "success", call: "buy", value: PRICE });
      });

      await test.step("a third egg for the same wallet is not offered", async () => {
        await page2.waitForTimeout(3_000);
        await shot(page2, "22-third-egg");
        const offered = await card2.locator(".founder-buy .btn.primary").count();
        evidence.notes.push(
          `after two eggs the card ${offered ? "still offers" : "no longer offers"} a purchase: ${(await card2.innerText()).replace(/\s+/g, " ")}`,
        );
        expect.soft(offered, "no purchase offered once the wallet has its two").toBe(0);
        await expect
          .soft(card2.locator(".founder-full"))
          .toContainText(W("as many as one wallet may buy", "到了每个钱包的上限"));
        if (offered) {
          // what a player who presses it meets: refused before any transaction, nothing taken
          const was = await chainNow("before a third egg");
          await card2.locator(".founder-buy .btn.primary").click();
          const popup = await nextPopup(ctx, id, 20_000);
          if (popup) {
            await shot(popup, "23-third-egg-popup");
            evidence.popups.push({ label: "23-third-egg", text: (await popupText(popup)).slice(0, 600) });
            await pressCancel(popup);
          }
          await expect(card2.locator(".founder-note.bad")).toContainText(
            /as many founder eggs as one wallet may buy|Nothing was|已经到上限|没有签名/,
            {
              timeout: 60_000,
            },
          );
          await shot(page2, "24-third-egg-refused");
          const after = await chainNow("after a third egg was asked for");
          expect(after.held).toBe(was.held);
          expect(after.boughtBy).toBe(2n);
        }
      });

      let keptPet = 0n;
      await test.step("a pet kept the ordinary way (PetRegistry), checked in Rabby", async () => {
        await page2.fill("#pet-name", EMBER);
        await page2.click(".hatch-go");
        await page2.locator(".stage").waitFor({ timeout: 60_000 });
        await page2.waitForTimeout(1_200);
        await dismiss(page2);
        await sheet(page2, "me");
        const keep = page2.locator(".chainpanel.onchain [data-hint=keep]").last();
        await keep.scrollIntoViewIfNeeded();
        await shot(page2, "25-keep");
        await keep.click();
        const registry = (
          JSON.parse(readFileSync(join(run.dir, "founders", "deployment.json"), "utf8")) as { registry: Address }
        ).registry;
        await walletAsks("26-keep", { to: registry, fn: "registry", value: 0n }, "confirm");
        await expect(page2.locator(".chainpanel.onchain .chain-row")).toBeVisible({ timeout: 300_000 });
        keptPet = BigInt(
          await page2.evaluate(
            () =>
              Object.values(
                JSON.parse(localStorage.getItem("lingxi.chain.v2") ?? "{}") as Record<string, { petId?: string }>,
              ).find((r) => r?.petId)!.petId!,
          ),
        );
        const owner = await f.pub.readContract({
          address: registry,
          abi: [
            {
              type: "function",
              name: "ownerOf",
              stateMutability: "view",
              inputs: [{ type: "uint256" }],
              outputs: [{ type: "address" }],
            },
          ] as const,
          functionName: "ownerOf",
          args: [keptPet],
        });
        expect(owner.toLowerCase(), "kept, owned by the Rabby account").toBe(ME.toLowerCase());
        await shot(page2, "27-kept");
      });

      await test.step("crowned with egg #2 (FounderEggs.crown, no OKB), read back from the chain", async () => {
        const from = await f.pub.getBlockNumber();
        const crown = page2.locator(".founder-row", { hasText: W("founder's mark", "创始印记") });
        await crown.scrollIntoViewIfNeeded();
        await shot(page2, "28-crown-row");
        const done = await record(page2, "crown", EMBER);
        await crown.locator(".btn.primary").click();
        await expect(page2.locator(".founder-confirm")).toContainText(W("cannot be undone", "不能退回"));
        await shot(page2, "29-crown-confirm");
        await page2.locator(".founder-confirm .btn.primary").click();
        await walletAsks("30-crown", { to: f.eggs, fn: "crown", value: 0n }, "confirm");
        await expect(
          page2.locator(".founder-row b", { hasText: W(`Founder #${E1 + 1} / 419`, `创始 #${E1 + 1} / 419`) }),
        ).toBeVisible({
          timeout: 300_000,
        });
        await done();
        await shot(page2, "31-crowned");
        // plan 47 B1 (T15): the Pet sheet closed by its own button and opened again on the founder's row
        const sheetMoment = await record(page2, "pet-sheet-close-open", EMBER);
        await page2.locator(".sheet .shead .round-btn").last().click();
        await page2.locator(".founder-row").first().waitFor({ state: "detached", timeout: 30_000 });
        await page2.waitForTimeout(800);
        await page2.locator(".tab[data-hint=tab-me]").click();
        await page2.locator(".founder-row").first().waitFor({ timeout: 60_000 });
        await page2.waitForTimeout(1_500);
        await sheetMoment();
        const after = await chainNow("after crowning with egg #2");
        expect(after.eggsOwned).toBe(0n);
        expect(after.held, "the contract holds the two purchases").toBe(2n * PRICE + before.held);
        const txs = await decodedSince(from + 1n);
        const c = txs.find((t) => t.call === "crown");
        expect(c).toMatchObject({ status: "success", value: 0n });
        expect(c!.events.find((e) => e.event === "Founded")?.args).toMatchObject({
          eggId: BigInt(E1 + 1),
          petId: keptPet,
          hatched: false,
        });
        expect(
          await f.pub.readContract({ address: f.eggs, abi: founderEggsAbi, functionName: "numberOf", args: [keptPet] }),
        ).toBe(BigInt(E1 + 1));
        expect(
          await f.pub.readContract({
            address: f.eggs,
            abi: founderEggsAbi,
            functionName: "petOfEgg",
            args: [BigInt(E1 + 1)],
          }),
        ).toBe(keptPet);
      });
      founderPets.push(keptPet);

      await test.step("the founders' pictures as X Layer draws them, in each line, for the palettes' check", async () => {
        await founderPictures(ctx, founderPets, run.dir);
      });
      save();
      expect.soft(evidence.errors, "no console or page errors in the game").toEqual([]);
    } finally {
      save();
      await ctx.close().catch(() => {});
    }
  });
});
