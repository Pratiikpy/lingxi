/**
 * Journey 34, the wallet matrix (Half B batch 7: rows W08 to W21 and X05 of tapeout/48-HALF-B-COVERAGE-MAP.md;
 * QA_MASTER_GUIDE Part 7, "failure paths"). Every paid flow of the founder eggs, the season pass and the keepsakes, the
 * keep and the BEM shops, played with Rabby (a throwaway key, test accounts 5 and 6, funded only on the suite's fork)
 * in the wallet states a real player meets: the connection refused, a too-low balance, the wallet on another network,
 * a rejected transaction, the page closed after signing, the wallet locked, the account switched, a too-low gas limit
 * set in the wallet, a transaction sped up or cancelled, the node gone between signing and the receipt, two wallet
 * extensions at once. Each time the game's words are read, the chain is read back (nonce, balances, holdings, decoded
 * receipts), and the game is played on to show it recovers.
 *
 * Built on journeys 21, 32 and 33 and their helpers: every popup is photographed before it is pressed and the first
 * transaction of each action is checked (network, contract, selector, exact value) against what the game promised.
 * The game's own RPC goes through a small proxy here, so the node can be taken away from the game alone (W20) while
 * Rabby and the fork carry on. Rabby's own gas estimate on the fork is mainnet's (F10, F11, P47-5): the founder, pass
 * and keepsake calls now carry the game's own limit (O18) and are confirmed as Rabby proposes them, which is W17's
 * replay; the registry's checkpoint and the BEM calls are given a limit by hand, as a player can, and say so.
 *
 * Evidence: qa/play/2026-12-05/halfb-batch7 (LINGXI_BATCH7_OUT), evidence.json beside the pictures.
 */
import { createServer, type Server } from "node:http";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type BrowserContext, type Page, chromium } from "@playwright/test";
import {
  type Abi,
  type Address,
  type Hash,
  type Hex,
  createWalletClient,
  decodeFunctionData,
  erc20Abi,
  formatEther,
  http,
  parseEventLogs,
  toFunctionSelector,
  toHex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { founderEggsAbi } from "../../packages/chain/src/founderEggsAbi";
import { keepsakesAbi } from "../../packages/chain/src/keepsakesAbi";
import { petRegistryAbi } from "../../packages/chain/src/registryAbi";
import { seasonPassAbi } from "../../packages/chain/src/seasonPassAbi";
import { giveToken } from "../../packages/chain/scripts/lib/forkFund";
import { RABBY_GAME_PORT, ROOT, testAccount } from "../harness/run";
import { answers, freePort, start, stop, waitFor, type Started } from "../harness/procs";
import { dismiss, expect, sheet } from "../fixtures";
import { type Passes, moveClock, startPasses } from "../helpers/passes";
import { reach } from "../helpers/chain";
import {
  RABBY_EXT,
  importKey,
  launchRabby,
  lockRabby,
  nextPopup,
  popupText,
  pressCancel,
  pressMain,
  rabbyMentions,
  rabbySays,
  rawClick,
  readAlerts,
  setGasLimitIn,
  setUpRabby,
  switchAccount,
  unlockRabby,
} from "../helpers/rabby";
import { test } from "./play";

const OUT =
  process.env.LINGXI_BATCH7_OUT ?? join(__dirname, "..", "..", "..", "qa", "play", "2026-12-05", "halfb-batch7");
const ME_ACC = testAccount(5);
const ME = ME_ACC.address;
const KEY = toHex(ME_ACC.getHdKey().privateKey!);
const ME2_ACC = testAccount(6);
const ME2 = ME2_ACC.address;
const KEY2 = toHex(ME2_ACC.getHdKey().privateKey!);
/** friends a pass is given to: test accounts nothing here signs with */
const FRIENDS = [7, 8, 9, 10, 11].map((i) => testAccount(i).address);
const PASSWORD = "lingxi-batch7-rabby";
const OKB = 10n ** 18n;
const EGG_PRICE = 10n ** 17n;
const PASS_PRICE = 10n ** 17n;
const KEEPSAKE_PRICE = 5n * 10n ** 16n;
/** the limit set by hand where Rabby's mainnet estimate cannot see a fork-only pet or balance (F10, F11, P47-5) */
const HAND_GAS = 2_000_000n;
/** W17: a limit far below what a pass purchase uses (about 310,000) */
const LOW_GAS = 60_000n;
const short = (a: string) => `${a.slice(0, 8)}...${a.slice(-6)}`.toLowerCase();

let ps: Passes;
let founders: { eggs: Address; look: Address; block: number };
let registry: Address;
let itemShop: Address;
let extrasAt: Address;
let bem: Address;
const games: Started[] = [];
let gameA = "";
let gameB = "";
let ctx: BrowserContext;
let rabbyId = "";
let proxy: Server;
let proxyDown = false;
let forkRpc = "";

/** everything Rabby, the game and the chain said, per row */
const evidence: {
  rows: Record<string, string[]>;
  popups: unknown[];
  chain: unknown[];
  errors: string[];
  harness: string[];
  failed?: string[];
} = { rows: {}, popups: [], chain: [], errors: [], harness: [] };
const note = (row: string, line: string) => {
  (evidence.rows[row] ??= []).push(line);
  save();
};
/** each worker's evidence in a file of its own: a restarted worker must not write over what the last one found */
const STARTED = new Date().toISOString().replace(/[:.]/g, "-");
const save = () => {
  mkdirSync(OUT, { recursive: true });
  evidence.failed = failed;
  writeFileSync(
    join(OUT, `evidence-${STARTED}.json`),
    JSON.stringify(evidence, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2),
  );
};
const shot = async (page: Page, name: string) => {
  await page.screenshot({ path: join(OUT, `${name}.png`) }).catch(() => {});
};

/**
 * A check that records its failure in the evidence instead of failing the test: a failed test restarts Playwright's
 * worker, which would set the fork, the games and Rabby up again in the middle of the matrix. Every failure is listed
 * in evidence.json under `failed`, with its row's words beside it.
 */
const failed: string[] = [];
const check = ((v: unknown, msg?: string) => {
  const record = (e: unknown) => {
    failed.push(
      `${msg ?? ""}: ${String((e as Error).message ?? e)
        .replace(/\s+/g, " ")
        .slice(0, 400)}`,
    );
    save();
  };
  const wrap = (o: object): unknown =>
    new Proxy(o, {
      get(t, k) {
        const val = (t as Record<string | symbol, unknown>)[k];
        if (k === "not" || k === "resolves" || k === "rejects") return wrap(val as object);
        if (typeof val !== "function") return val;
        return (...a: unknown[]) => {
          try {
            const r = (val as (...x: unknown[]) => unknown).apply(t, a);
            return r && typeof (r as Promise<unknown>).then === "function" ? (r as Promise<unknown>).catch(record) : r;
          } catch (e) {
            record(e);
            return undefined;
          }
        };
      },
    });
  return wrap(expect(v as never, msg));
}) as unknown as typeof expect;

test.use({ trace: "off" });

test.describe("journey 34: the wallet matrix with Rabby", () => {
  test.skip(!!process.env.LINGXI_PLAY_SITE, "the fork only: a wallet extension pays gas");

  test.beforeAll(async ({ run }) => {
    test.setTimeout(45 * 60_000);
    mkdirSync(OUT, { recursive: true });
    forkRpc = run.fork.rpc;
    const node = process.execPath;
    const tsx = join(ROOT, "node_modules/tsx/dist/cli.mjs");
    // the founder eggs, by their own script as a rehearsal, the sale opened a day ago (helpers/founders.ts, no server)
    const dir = join(run.dir, "batch7");
    mkdirSync(dir, { recursive: true });
    const file = join(dir, "deployment.json");
    const base = JSON.parse(readFileSync(join(run.dir, "deployment.json"), "utf8")) as Record<string, unknown>;
    registry = base.registry as Address;
    itemShop = base.itemShop as Address;
    extrasAt = base.extras as Address;
    writeFileSync(file, JSON.stringify(base, null, 2));
    ps = await startPasses(run, { serverless: true, wallets: [] });
    const opens = new Date(Number((await ps.pub.getBlock()).timestamp) * 1000 - 25 * 3600_000).toISOString();
    const deploy = () =>
      spawnSync(
        node,
        [tsx, "scripts/deploy-founders.ts", "--deployment", file, "--opens", opens, "--rpc", run.fork.rpc, "--dry"],
        { cwd: join(ROOT, "packages/chain"), encoding: "utf8" },
      );
    let out = deploy();
    if (!/FounderEggs 0x/.test(out.stdout)) out = deploy();
    const m = /FounderEggs (0x[0-9a-fA-F]{40}) \(block (\d+)\), FounderLook (0x[0-9a-fA-F]{40})/.exec(out.stdout);
    if (!m) throw new Error(`the founder eggs did not deploy: ${(out.stderr || out.stdout).slice(-600)}`);
    founders = { eggs: m[1] as Address, block: Number(m[2]), look: m[3] as Address };
    bem = (await ps.pub.readContract({
      address: itemShop,
      abi: [{ type: "function", name: "bem", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] }],
      functionName: "bem",
    })) as Address;

    // the two Rabby accounts: plain wallets on the fork, 10 OKB each; BEM for the first only (W16 needs the second dry)
    for (const a of [ME, ME2]) {
      await ps.pub.request({ method: "anvil_setCode" as never, params: [a, "0x"] as never });
      await ps.pub.request({ method: "anvil_setBalance" as never, params: [a, toHex(10n * OKB)] as never });
    }
    await giveToken(ps.pub, bem, ME, 1_000n * 10n ** 8n);

    // the game's RPC: the fork through a proxy the journey can take away (W20)
    const proxyPort = await freePort();
    proxy = createServer((req, res) => {
      res.setHeader("access-control-allow-origin", "*");
      res.setHeader("access-control-allow-headers", "content-type");
      res.setHeader("access-control-allow-methods", "POST, OPTIONS");
      if (req.method === "OPTIONS") return void res.writeHead(204).end();
      if (proxyDown) return void req.socket.destroy();
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        fetch(run.fork.rpc, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: Buffer.concat(chunks),
        }).then(
          async (r) => res.writeHead(r.status, { "content-type": "application/json" }).end(await r.text()),
          () => req.socket.destroy(),
        );
      });
    });
    await new Promise<void>((r) => proxy.listen(proxyPort, "127.0.0.1", () => r()));
    const gameRpc = `http://127.0.0.1:${proxyPort}`;

    // game A: as the site runs (the suite's server, on the port it lets in); game B: a second device with no server,
    // so its clock is X Layer's latest block and the keepsake's day can come by moving the fork's clock
    const vite = join(ROOT, "apps/web/node_modules/vite/bin/vite.js");
    const portB = await freePort();
    for (const [port, api] of [
      [RABBY_GAME_PORT, run.api],
      [portB, ""],
    ] as const) {
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        LINGXI_E2E: "1",
        LINGXI_VITE_CACHE: join(dir, `vite-cache-${port}`),
        VITE_CHAIN: "rehearsal",
        VITE_RPC: gameRpc,
        VITE_API_URL: api,
        VITE_LIVE_URL: api ? `${api.replace("http", "ws")}/live` : "",
        VITE_FOUNDER_EGGS: founders.eggs,
        VITE_FOUNDER_LOOK: founders.look,
        VITE_FOUNDER_EGGS_BLOCK: String(founders.block),
        VITE_SEASON_PASS: ps.pass,
        VITE_SEASON_PASS_BLOCK: String(ps.passBlock),
        VITE_SEASON_ITEMS: JSON.stringify(ps.items),
        VITE_KEEPSAKES: ps.keepsakes,
        VITE_KEEPSAKES_BLOCK: String(ps.keepsakesBlock),
      };
      // no built-in key: the wallet is the extension's
      delete env.VITE_DEV_KEY;
      const g = start(
        `batch7-game-${port}`,
        node,
        [vite, "--port", String(port), "--strictPort", "--host", "localhost"],
        {
          cwd: join(ROOT, "apps/web"),
          env,
          log: join(dir, `game-${port}.log`),
        },
      );
      games.push(g);
      await waitFor(`game ${port}`, () => answers(`http://localhost:${port}/play.html`), 120_000, g.log);
    }
    gameA = `http://localhost:${RABBY_GAME_PORT}`;
    gameB = `http://localhost:${portB}`;
    evidence.harness.push(
      `fork ${run.fork.rpc}; game RPC proxy ${gameRpc}; FounderEggs ${founders.eggs}; SeasonPass ${ps.pass}; Keepsakes ${ps.keepsakes}; registry ${registry}; itemShop ${itemShop}; extras ${extrasAt}; BEM ${bem}`,
    );

    const launched = await launchRabby(join(dir, `rabby-profile-${Date.now()}`));
    ctx = launched.ctx;
    rabbyId = launched.id;
    await setUpRabby(ctx, rabbyId, {
      key: KEY,
      addressStart: ME.slice(0, 8),
      rpc: run.fork.rpc,
      password: PASSWORD,
      shot: (p, n) => shot(p, `00-rabby-${n}`),
    });
    save();
  });

  test.afterAll(async () => {
    save();
    await setAutomine(true).catch(() => {});
    await ctx?.close().catch(() => {});
    proxy?.close();
    for (const g of games) stop(g);
  });

  // ---- the chain, read directly -----------------------------------------------------------------------------------
  const nonce = (who: Address = ME) => ps.pub.getTransactionCount({ address: who });
  const okbOf = (who: Address = ME) => ps.pub.getBalance({ address: who });
  const setAutomine = async (on: boolean) =>
    ps.pub.request({ method: "evm_setAutomine" as never, params: [on] as never });
  const mine = async () => ps.pub.request({ method: "evm_mine" as never, params: [] as never });
  const setOkb = (who: Address, wei: bigint) =>
    ps.pub.request({ method: "anvil_setBalance" as never, params: [who, toHex(wei)] as never });
  /** every transaction from `who` mined since `from`, decoded against `abis` by its target */
  const txsSince = async (from: bigint, who: Address, abis: Record<string, Abi>) => {
    const head = await ps.pub.getBlockNumber();
    const out: Array<{
      hash: Hash;
      to: string;
      status: string;
      value: bigint;
      call: string;
      args: unknown;
      events: Array<{ event: string; args: unknown }>;
      gas: bigint;
      gasUsed: bigint;
      fee: bigint;
      nonce: number;
    }> = [];
    for (let b = from; b <= head; b++) {
      const block = await ps.pub.getBlock({ blockNumber: b, includeTransactions: true });
      for (const tx of block.transactions) {
        if (typeof tx === "string" || tx.from.toLowerCase() !== who.toLowerCase()) continue;
        const rc = await ps.pub.getTransactionReceipt({ hash: tx.hash });
        const abi = abis[(tx.to ?? "").toLowerCase()];
        let call = tx.input === "0x" ? "transfer" : "?";
        let args: unknown = null;
        let events: Array<{ event: string; args: unknown }> = [];
        if (abi) {
          try {
            const d = decodeFunctionData({ abi, data: tx.input });
            call = d.functionName;
            args = d.args;
          } catch {
            call = tx.input.slice(0, 10);
          }
          events = parseEventLogs({ abi, logs: rc.logs }).map((e) => ({
            event: (e as { eventName: string }).eventName,
            args: (e as { args: unknown }).args,
          }));
        }
        out.push({
          hash: tx.hash,
          to: tx.to ?? "",
          status: rc.status,
          value: tx.value,
          call,
          args,
          events,
          gas: tx.gas,
          gasUsed: rc.gasUsed,
          fee: rc.gasUsed * rc.effectiveGasPrice,
          nonce: tx.nonce,
        });
      }
    }
    evidence.chain.push({ from, who, txs: out });
    return out;
  };
  const ABIS = () => ({
    [founders.eggs.toLowerCase()]: founderEggsAbi as Abi,
    [ps.pass.toLowerCase()]: seasonPassAbi as Abi,
    [ps.keepsakes.toLowerCase()]: keepsakesAbi as Abi,
    [registry.toLowerCase()]: petRegistryAbi as Abi,
    [bem.toLowerCase()]: erc20Abi as Abi,
  });

  // ---- Rabby's popups -----------------------------------------------------------------------------------------------
  type Want = { to: Address; abi?: Abi; fn?: string; value: bigint };
  type Ask = {
    decide: "confirm" | "reject";
    /** a gas limit set in Rabby before confirming (a player's own setting) */
    gas?: bigint;
    /** closes this game page the moment the transaction is confirmed (W18) */
    closeAfter?: Page;
    /** how long to wait for the first popup */
    wait?: number;
    /** only the first transaction is answered; later popups are left for the caller */
    firstOnly?: boolean;
  };
  /**
   * The popups one action opens, each photographed before anything is pressed: a connection or an unlock is answered,
   * the first transaction checked against what the game promised and then confirmed or turned down; further
   * transactions are photographed and confirmed. Returns what each said.
   */
  const walletAsks = async (label: string, want: Want | null, ask: Ask) => {
    const seen: string[] = [];
    let txs = 0;
    for (let n = 1; n <= 6; n++) {
      const popup = await nextPopup(ctx, rabbyId, txs ? 20_000 : (ask.wait ?? 90_000));
      if (!popup) break;
      await popup.waitForTimeout(3_500);
      const text = await popupText(popup);
      seen.push(text.slice(0, 300));
      await shot(popup, `${label}-popup-${n}`);
      if (
        await popup
          .locator('input[type="password"]')
          .isVisible()
          .catch(() => false)
      ) {
        evidence.popups.push({ label, n, kind: "unlock", text: text.slice(0, 300) });
        await unlockRabby(popup, PASSWORD);
        await shot(popup, `${label}-popup-${n}-unlocked`);
        continue;
      }
      const isTx =
        (await popup.getByText(rabbySays("View Raw")).count()) > 0 ||
        rabbyMentions(
          "Interact contract",
          "Simulation Results",
          "Simulation Failed",
          "Contract Call",
          "Send Token",
        ).test(text);
      if (!isTx) {
        evidence.popups.push({ label, n, kind: "other", text: text.slice(0, 300) });
        if (ask.decide === "reject" && /connect|连接/i.test(text) && !want) {
          await pressCancel(popup);
          await shot(popup, `${label}-popup-${n}-cancelled`);
          return seen;
        }
        await readAlerts(popup);
        await pressMain(popup);
        continue;
      }
      txs++;
      let raw = "";
      const viewRaw = popup.getByText(rabbySays("View Raw")).first();
      if (txs === 1 && (await viewRaw.isVisible().catch(() => false))) {
        await viewRaw.click().catch(() => {});
        await popup.waitForTimeout(1_200);
        raw = (await popupText(popup)).slice(0, 3000);
        await shot(popup, `${label}-popup-${n}-raw`);
        await popup.keyboard.press("Escape").catch(() => {});
        const close = popup.locator(".ant-drawer-close, .ant-modal-close, [aria-label=Close]").first();
        if (await close.isVisible().catch(() => false)) await close.click().catch(() => {});
        await popup.waitForTimeout(600);
      }
      evidence.popups.push({ label, n, kind: "transaction", text: text.slice(0, 500), raw: raw.slice(0, 1500) });
      if (txs === 1 && want) {
        const all = `${text} ${raw}`.toLowerCase();
        check(text, `${label}: Rabby names X Layer`).toMatch(/X Layer/);
        check(all, `${label}: the contract is ${want.to}`).toContain(short(want.to));
        if (want.abi && want.fn) {
          const f = (want.abi as unknown as Array<{ type: string; name?: string }>).find(
            (x) => x.type === "function" && x.name === want.fn,
          );
          const sel = toFunctionSelector(f as never);
          check(all, `${label}: the call is ${want.fn} (${sel})`).toContain(sel.slice(2));
        }
        if (want.value > 0n) {
          check(text, `${label}: Rabby shows exactly ${formatEther(want.value)} OKB leaving`).toMatch(
            // "- 0.1 OKB" when Rabby's mainnet simulation runs; "Send token 0.1 OKB" when it cannot (F11, P47-5)
            new RegExp(`(-|支付\\s*OKB|Send token)\\s*${formatEther(want.value).replace(".", "\\.")}0*\\s*OKB`),
          );
          check(all, `${label}: the raw value is ${toHex(want.value)}`).toContain(toHex(want.value).slice(2));
        }
      }
      if (txs === 1 && ask.decide === "reject") {
        await pressCancel(popup);
        await shot(popup, `${label}-popup-${n}-rejected`);
        return seen;
      }
      await readAlerts(popup);
      if (txs === 1 && ask.gas) {
        await setGasLimitIn(popup, ask.gas);
        await shot(popup, `${label}-popup-${n}-gas-${ask.gas}`);
      }
      for (let i = 0; i < 3 && !popup.isClosed(); i++) await pressMain(popup, 15);
      if (txs === 1 && ask.closeAfter) {
        await ask.closeAfter.close();
        return seen;
      }
      if (txs === 1 && ask.firstOnly) return seen;
    }
    return seen;
  };
  /** no transaction popup opens within `ms` (a connection is accepted on the way); true when none did */
  const noTxPopup = async (label: string, ms = 15_000) => {
    const until = Date.now() + ms;
    while (Date.now() < until) {
      const popup = await nextPopup(ctx, rabbyId, Math.max(500, until - Date.now()));
      if (!popup) return true;
      await popup.waitForTimeout(3_000);
      const text = await popupText(popup);
      await shot(popup, `${label}-unexpected-popup`);
      if ((await popup.getByText(rabbySays("View Raw")).count()) > 0) {
        await pressCancel(popup);
        return false;
      }
      await pressMain(popup);
      evidence.popups.push({ label, kind: "other", text: text.slice(0, 300) });
    }
    return true;
  };

  // ---- the game -----------------------------------------------------------------------------------------------------
  const watch = (p: Page, tag: string) => {
    p.on("console", (m) => {
      if (m.type() !== "error") return;
      // the node taken away on purpose (W20): its failed reads are the test's doing
      if (proxyDown && /Failed to load resource|ERR_EMPTY_RESPONSE|fetch/i.test(m.text())) return;
      evidence.errors.push(`${tag} ${p.url()}: ${m.text().slice(0, 240)}`);
    });
    p.on("pageerror", (e) => evidence.errors.push(`${tag} ${p.url()}: ${e.message.slice(0, 240)}`));
  };
  const open = async (url: string, tag: string, waitFor: "hatch" | "stage") => {
    const page = await ctx.newPage();
    watch(page, tag);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(
      `if (location.protocol.startsWith("http")) { localStorage.setItem('lingxi.reveal.v1','1'); localStorage.setItem('lingxi.lang','en'); }`,
    );
    await page.goto(`${url}/play.html`);
    if (waitFor === "hatch") {
      await page.locator(".hatch").first().waitFor({ timeout: 120_000 });
      await page.locator("div[data-prerender]").waitFor({ state: "detached", timeout: 60_000 });
      await page.locator(".founder-card .founder-terms").waitFor({ timeout: 120_000 });
    } else {
      await page.locator(".stage").waitFor({ timeout: 120_000 });
      await page.waitForTimeout(1_500);
      await dismiss(page);
    }
    return page;
  };
  const hatchPlain = async (page: Page, name: string) => {
    await page.locator("#pet-name").fill("");
    await page.locator("#pet-name").pressSequentially(name, { delay: 30 });
    await page.click(".hatch-go");
    await page.locator(".stage").waitFor({ timeout: 60_000 });
    await page.waitForTimeout(1_200);
    await dismiss(page);
  };
  /**
   * The game at home with a pet kept on X Layer by the Rabby account: as it is when an earlier test of this journey
   * left it, or, on a fresh browser (a restarted worker), hatched and kept now with Rabby.
   */
  const home = async (url: string, tag: string, name: string) => {
    const page = await ctx.newPage();
    watch(page, tag);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(
      `if (location.protocol.startsWith("http")) { localStorage.setItem('lingxi.reveal.v1','1'); localStorage.setItem('lingxi.lang','en'); }`,
    );
    await page.goto(`${url}/play.html`);
    await page.locator(".hatch, .stage").first().waitFor({ timeout: 120_000 });
    await page.waitForTimeout(1_500);
    if (!(await page.locator(".stage").count())) {
      await page.locator("div[data-prerender]").waitFor({ state: "detached", timeout: 60_000 });
      await hatchPlain(page, name);
    }
    await dismiss(page);
    const kept = await page.evaluate(() =>
      Object.values(
        JSON.parse(localStorage.getItem("lingxi.chain.v2") ?? "{}") as Record<string, { petId?: string } | null>,
      ).some((r) => r?.petId),
    );
    if (!kept) {
      await sheet(page, "me");
      const keep = page.locator(".chainpanel.onchain [data-hint=keep]").last();
      await keep.scrollIntoViewIfNeeded();
      await keep.click();
      await walletAsks(`${tag}-keep`, null, { decide: "confirm" });
      await page.locator(".chainpanel.onchain .chain-row").waitFor({ timeout: 240_000 });
      await page.keyboard.press("Escape");
      evidence.harness.push(`${tag}: a fresh browser, so ${name} was hatched and kept with Rabby first`);
    }
    return page;
  };
  /** the chain id the page's wallet is on, as the page asks it */
  const chainIdOf = (page: Page) =>
    page.evaluate(async () => {
      const w = window as unknown as { okxwallet?: unknown; ethereum?: { request: (a: unknown) => Promise<string> } };
      return w.ethereum ? await w.ethereum.request({ method: "eth_chainId" }) : "none";
    });

  // =================================================================================================================
  test("founder eggs: refused connection (W09), too little OKB (W15), wrong network (W08), the game's gas (W17/O18), a rejected hatch and the page closed after signing (X05, W18)", async () => {
    test.setTimeout(40 * 60_000);
    const page = await open(gameA, "A", "hatch");
    const card = page.locator(".founder-card");
    await check(card).toContainText("0.1 OKB each");
    await shot(page, "w09-01-card");
    const buy = card.locator(".founder-buy .btn.primary");

    await test.step("W09: the connection refused in Rabby", async () => {
      const n0 = await nonce();
      await buy.click();
      await walletAsks("w09-02-connect", null, { decide: "reject" });
      await check(card.locator(".founder-note")).toBeVisible({ timeout: 60_000 });
      const said = await card.locator(".founder-note").innerText();
      await shot(page, "w09-03-refused");
      note("W09", `connect refused: the card said "${said}"`);
      check(said).toBe("Nothing was signed, so nothing changed.");
      await check(buy, "no stuck spinner: Buy is back").toBeEnabled({ timeout: 10_000 });
      check(await buy.innerText()).not.toMatch(/…/);
      check(await nonce(), "nothing was sent").toBe(n0);
    });

    await test.step("W15: too little OKB for an egg (0.05 OKB held)", async () => {
      await setOkb(ME, 5n * 10n ** 16n);
      const [n0, b0] = [await nonce(), await okbOf()];
      await buy.click();
      // the retry of W09: the connection is accepted this time
      const asked = await walletAsks("w15-01-founder", null, { decide: "confirm", wait: 30_000 });
      note("W09", `retry: Rabby asked ${asked.length} time(s) (${asked.map((s) => s.slice(0, 60)).join(" | ")})`);
      await check(card.locator(".founder-note")).toBeVisible({ timeout: 60_000 });
      const said = await card.locator(".founder-note").innerText();
      await shot(page, "w15-02-founder-said");
      note("W15", `founder buy with 0.05 OKB: "${said}"; transaction popups after the connect: ${asked.length - 1}`);
      check(said).toContain("doesn't hold enough OKB");
      check(await nonce()).toBe(n0);
      check(await okbOf()).toBe(b0);
      await setOkb(ME, 10n * OKB);
    });

    await test.step("W08: the wallet on Ethereum, Buy pressed: the game moves it to X Layer, no reload", async () => {
      await page.evaluate(() => ((window as unknown as { __b7: number }).__b7 = 7));
      const switched = page.evaluate(async () => {
        const w = window as unknown as { ethereum: { request: (a: unknown) => Promise<unknown> } };
        try {
          await w.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x1" }] });
          return "ok";
        } catch (e) {
          return String((e as Error).message ?? e);
        }
      });
      // Rabby may ask before moving the site to another network
      const p = await nextPopup(ctx, rabbyId, 6_000);
      if (p) {
        await p.waitForTimeout(2_000);
        await shot(p, "w08-01-switch-popup");
        await pressMain(p);
      }
      note("W08", `the site put on Ethereum: ${await switched}; eth_chainId now ${await chainIdOf(page)}`);
      check(await chainIdOf(page)).toBe("0x1");
      await shot(page, "w08-02-on-ethereum");
      const n0 = await nonce();
      const from = (await ps.pub.getBlockNumber()) + 1n;
      await buy.click();
      // W17 replay of O18: confirmed as Rabby proposes it, with no limit set by hand
      await walletAsks(
        "w08-03-buy",
        { to: founders.eggs, abi: founderEggsAbi as Abi, fn: "buy", value: EGG_PRICE },
        {
          decide: "confirm",
        },
      );
      await check(card.locator(".founder-note.ok")).toContainText("#1", { timeout: 240_000 });
      await shot(page, "w08-04-bought");
      const after = await chainIdOf(page);
      const same = await page.evaluate(() => (window as unknown as { __b7?: number }).__b7 === 7);
      const txs = await txsSince(from, ME, ABIS());
      note(
        "W08",
        `after Buy: eth_chainId ${after}, page not reloaded ${same}; txs ${txs.length}: ${txs.map((t) => `${t.call} ${t.status} value ${formatEther(t.value)}`).join("; ")}`,
      );
      check(after).toBe("0xc4");
      check(same, "no reload").toBe(true);
      check(txs).toHaveLength(1);
      check(txs[0]).toMatchObject({ status: "success", call: "buy", value: EGG_PRICE });
      check(await nonce()).toBe(n0 + 1);
      note(
        "W17",
        `O18 replay: founder buy confirmed with Rabby's own proposal; on chain gas limit ${txs[0]!.gas}, used ${txs[0]!.gasUsed}, status ${txs[0]!.status}`,
      );
      check(txs[0]!.gas, "the limit carried is above what it used").toBeGreaterThan(txs[0]!.gasUsed);
      note(
        "W14",
        `founder buy: card "0.1 OKB each"; tx value ${formatEther(txs[0]!.value)} OKB; Bought.paid ${String((txs[0]!.events.find((e) => e.event === "Bought")?.args as { paid?: bigint })?.paid)}; fee ${formatEther(txs[0]!.fee)} OKB`,
      );
    });

    await test.step("X05: the hatch from egg #1 turned down in Rabby", async () => {
      const n0 = await nonce();
      await page.locator(".founder-choice").click();
      await page.locator("#pet-name").fill("");
      await page.locator("#pet-name").pressSequentially("Dawn", { delay: 30 });
      await page.click(".hatch-go");
      await page.locator(".founder-confirm .btn.primary").click();
      await page.locator(".stage").waitFor({ timeout: 60_000 });
      await walletAsks(
        "x05-01-hatch",
        { to: founders.eggs, abi: founderEggsAbi as Abi, fn: "hatch", value: 0n },
        {
          decide: "reject",
        },
      );
      const task = page.locator(".founder-task");
      await check(task).toBeVisible({ timeout: 60_000 });
      await page.waitForTimeout(1_500);
      const said = await task.innerText();
      await shot(page, "x05-02-hatch-rejected");
      note("X05", `hatch from an egg rejected: "${said}"`);
      check(said).toContain("Nothing was signed");
      check(await nonce()).toBe(n0);
    });

    await test.step("W18: the hatch from egg #1 signed, the page closed before the receipt; found on the next visit", async () => {
      await dismiss(page);
      await sheet(page, "me");
      const row = page.locator(".founder-row").first();
      await row.waitFor({ timeout: 60_000 });
      await row.scrollIntoViewIfNeeded();
      await shot(page, "w18-01-hatch-retry-row");
      note(
        "X05",
        `retry after the rejected hatch: the Pet page row says "${(await row.innerText()).replace(/\s+/g, " ")}"`,
      );
      await row.locator(".btn.primary").click();
      await page.locator(".founder-confirm .btn.primary").click();
      await setAutomine(false);
      const from = (await ps.pub.getBlockNumber()) + 1n;
      try {
        await walletAsks(
          "w18-02-hatch",
          { to: founders.eggs, abi: founderEggsAbi as Abi, fn: "hatch", value: 0n },
          {
            decide: "confirm",
            closeAfter: page,
          },
        );
        await mine();
      } finally {
        await setAutomine(true);
      }
      const txs = await txsSince(from, ME, ABIS());
      note("W18", `hatch signed then the page closed: mined ${txs.map((t) => `${t.call} ${t.status}`).join("; ")}`);
      check(txs.find((t) => t.call === "hatch")?.status).toBe("success");
      const again = await open(gameA, "A2", "stage");
      await sheet(again, "me");
      const founderRow = again.locator(".founder-row b", { hasText: /Founder #1 \/ 419/ });
      const found = await founderRow
        .waitFor({ timeout: 120_000 })
        .then(() => true)
        .catch(() => false);
      await shot(again, "w18-03-hatch-next-visit");
      const rows = (await again.locator(".founder-row").allInnerTexts()).map((s) => s.replace(/\s+/g, " "));
      note("W18", `hatch: next visit shows founder #1: ${found}; rows: ${rows.join(" || ")}`);
      check(found).toBe(true);
      const kept = await again.evaluate(() =>
        Object.values(
          JSON.parse(localStorage.getItem("lingxi.chain.v2") ?? "{}") as Record<string, { petId?: string }>,
        ).map((r) => r?.petId ?? null),
      );
      note("W18", `hatch: the game's chain records after the visit: ${JSON.stringify(kept)}`);
      await again.close();
    });
  });

  // =================================================================================================================
  test("a second device: egg #2 bought with the page closed (W18), the keep and the crown turned down (X05), the crown with the page closed (W18)", async () => {
    test.setTimeout(40 * 60_000);
    let page = await open(gameB, "B", "hatch");
    const card = page.locator(".founder-card");
    await test.step("W18: egg #2 bought, the page closed before the receipt", async () => {
      await setAutomine(false);
      const from = (await ps.pub.getBlockNumber()) + 1n;
      try {
        await card.locator(".founder-buy .btn.primary").click();
        await walletAsks(
          "w18-10-buy",
          { to: founders.eggs, abi: founderEggsAbi as Abi, fn: "buy", value: EGG_PRICE },
          {
            decide: "confirm",
            closeAfter: page,
          },
        );
        await mine();
      } finally {
        await setAutomine(true);
      }
      const txs = await txsSince(from, ME, ABIS());
      note("W18", `egg buy signed then closed: ${txs.map((t) => `${t.call} ${t.status}`).join("; ")}`);
      page = await open(gameB, "B2", "hatch");
      const c = page.locator(".founder-card");
      await page.waitForTimeout(5_000);
      await shot(page, "w18-11-buy-next-visit");
      const text = (await c.innerText()).replace(/\s+/g, " ");
      const offered = await c.locator(".founder-buy .btn.primary").count();
      note("W18", `egg buy: next visit card says "${text}"; a purchase offered: ${offered > 0}`);
      check(offered, "no second purchase offered as if none happened").toBe(0);
      if (offered) {
        // what the player who checks the wallet sees
        const check = c.getByRole("button", { name: /Check my wallet|Already have/ }).first();
        if (await check.isVisible().catch(() => false)) {
          await check.click();
          await walletAsks("w18-12-check", null, { decide: "confirm", wait: 15_000 });
          await page.waitForTimeout(3_000);
          await shot(page, "w18-12-after-check");
          note("W18", `after "check my wallet": "${(await c.innerText()).replace(/\s+/g, " ")}"`);
        }
      }
    });

    await test.step("X05: the keep turned down, then kept", async () => {
      await hatchPlain(page, "Ember");
      await sheet(page, "me");
      const keep = page.locator(".chainpanel.onchain [data-hint=keep]").last();
      await keep.scrollIntoViewIfNeeded();
      const n0 = await nonce();
      await keep.click();
      await walletAsks(
        "x05-10-keep",
        { to: registry, abi: petRegistryAbi as Abi, fn: "hatch", value: 0n },
        {
          decide: "reject",
        },
      );
      await page.waitForTimeout(2_500);
      const panel = page.locator(".chainpanel.onchain");
      const said = (await panel.innerText()).replace(/\s+/g, " ");
      await shot(page, "x05-11-keep-rejected");
      note("X05", `keep rejected: the panel says "${said.slice(0, 400)}"`);
      check(await nonce()).toBe(n0);
      await keep.click();
      await walletAsks(
        "x05-12-keep",
        { to: registry, abi: petRegistryAbi as Abi, fn: "hatch", value: 0n },
        {
          decide: "confirm",
        },
      );
      await check(page.locator(".chainpanel.onchain .chain-row")).toBeVisible({ timeout: 240_000 });
      await shot(page, "x05-13-kept");
      note("X05", "keep: retry after the rejection kept the pet");
    });

    await test.step("X05: the crown turned down; W18: the crown signed and the page closed", async () => {
      const crown = () => page.locator(".founder-row", { hasText: "founder's mark" });
      await crown().scrollIntoViewIfNeeded();
      await shot(page, "x05-14-crown-row");
      const n0 = await nonce();
      await crown().locator(".btn.primary").click();
      await page.locator(".founder-confirm .btn.primary").click();
      await walletAsks(
        "x05-15-crown",
        { to: founders.eggs, abi: founderEggsAbi as Abi, fn: "crown", value: 0n },
        {
          decide: "reject",
        },
      );
      await page.waitForTimeout(2_500);
      const said = (await crown().innerText()).replace(/\s+/g, " ");
      await shot(page, "x05-16-crown-rejected");
      note("X05", `crown rejected: "${said}"`);
      check(said).toContain("Nothing was signed");
      check(await nonce()).toBe(n0);
      await setAutomine(false);
      const from = (await ps.pub.getBlockNumber()) + 1n;
      try {
        await crown().locator(".btn.primary").click();
        await page.locator(".founder-confirm .btn.primary").click();
        await walletAsks(
          "w18-20-crown",
          { to: founders.eggs, abi: founderEggsAbi as Abi, fn: "crown", value: 0n },
          {
            decide: "confirm",
            closeAfter: page,
          },
        );
        await mine();
      } finally {
        await setAutomine(true);
      }
      const txs = await txsSince(from, ME, ABIS());
      note("W18", `crown signed then closed: ${txs.map((t) => `${t.call} ${t.status}`).join("; ")}`);
      page = await open(gameB, "B3", "stage");
      await sheet(page, "me");
      const found = await page
        .locator(".founder-row b", { hasText: /Founder #2 \/ 419/ })
        .waitFor({ timeout: 120_000 })
        .then(() => true)
        .catch(() => false);
      await shot(page, "w18-21-crown-next-visit");
      note(
        "W18",
        `crown: next visit shows founder #2: ${found}; rows: ${(await page.locator(".founder-row").allInnerTexts()).map((s) => s.replace(/\s+/g, " ")).join(" || ")}`,
      );
      check(found).toBe(true);
      await page.close();
    });
  });

  // =================================================================================================================
  test("the season pass: too little OKB (W15), the page closed (W18), the wallet locked (W11), a low gas limit (W17), sped up and cancelled (W19), the node gone (W20)", async () => {
    test.setTimeout(60 * 60_000);
    let page = await home(gameA, "A3", "Momo");
    const openSeason = async (p: Page) => {
      await p.locator(".season-open").click();
      const card = p.locator(".pass-card").first();
      await check(card).toContainText("0.1 OKB", { timeout: 120_000 });
      return card;
    };
    let card = await openSeason(page);
    await shot(page, "pass-01-sheet");
    const gift = async (c: typeof card, friend: Address) => {
      const toFriend = c.getByRole("radio", { name: "A friend" });
      if (await toFriend.isVisible().catch(() => false)) await toFriend.click();
      else if (
        await c
          .locator(".pass-held .link")
          .isVisible()
          .catch(() => false)
      )
        await c.locator(".pass-held .link").click();
      await c.locator(".pass-friend input").fill(friend);
    };
    const want = { to: ps.pass, abi: seasonPassAbi as Abi, fn: "buy", value: PASS_PRICE };

    await test.step("W15: too little OKB for a pass", async () => {
      await setOkb(ME, 5n * 10n ** 16n);
      const n0 = await nonce();
      await card.locator(".pass-buy .btn.primary").click();
      const none = await noTxPopup("w15-10-pass", 15_000);
      await check(card.locator(".pass-note")).toBeVisible({ timeout: 60_000 });
      const said = await card.locator(".pass-note").innerText();
      await shot(page, "w15-11-pass-said");
      note("W15", `pass with 0.05 OKB: "${said}"; no transaction popup: ${none}`);
      check(said).toContain("doesn't hold enough OKB");
      check(await nonce()).toBe(n0);
      await setOkb(ME, 10n * OKB);
    });

    await test.step("W18: the pass for me signed, the page closed before the receipt", async () => {
      await setAutomine(false);
      const from = (await ps.pub.getBlockNumber()) + 1n;
      try {
        await card.locator(".pass-buy .btn.primary").click();
        await walletAsks("w18-30-pass", want, { decide: "confirm", closeAfter: page });
        await mine();
      } finally {
        await setAutomine(true);
      }
      const txs = await txsSince(from, ME, ABIS());
      note("W18", `pass signed then closed: ${txs.map((t) => `${t.call} ${t.status}`).join("; ")}`);
      note("W17", `O18 replay: pass buy on chain gas limit ${txs[0]?.gas}, used ${txs[0]?.gasUsed}, ${txs[0]?.status}`);
      note(
        "W14",
        `pass: card "0.1 OKB"; tx value ${formatEther(txs[0]?.value ?? 0n)} OKB; fee ${formatEther(txs[0]?.fee ?? 0n)}`,
      );
      page = await open(gameA, "A4", "stage");
      card = await openSeason(page);
      await page.waitForTimeout(4_000);
      await shot(page, "w18-31-pass-next-visit");
      const text = (await card.innerText()).replace(/\s+/g, " ");
      note("W18", `pass: next visit card says "${text.slice(0, 300)}"`);
      check(text).toContain("Your wallet holds this pass");
    });

    await test.step("W11: Rabby locked, Buy pressed: unlocked in the popup, the purchase made once", async () => {
      const lockPage = await lockRabby(ctx, rabbyId);
      await shot(lockPage, "w11-01-locked");
      await lockPage.close();
      const from = (await ps.pub.getBlockNumber()) + 1n;
      await gift(card, FRIENDS[0]!);
      await card.locator(".pass-buy .btn.primary").click();
      await page.waitForTimeout(1_500);
      await shot(page, "w11-02-game-while-locked");
      note("W11", `while locked the card says "${(await card.innerText()).replace(/\s+/g, " ").slice(-200)}"`);
      await walletAsks("w11-03-buy", want, { decide: "confirm" });
      await check(card.locator(".pass-note.ok")).toContainText("on its way", { timeout: 240_000 });
      await shot(page, "w11-04-bought");
      const txs = await txsSince(from, ME, ABIS());
      const passes = await ps.pub.readContract({
        address: ps.pass,
        abi: seasonPassAbi,
        functionName: "passesOf",
        args: [FRIENDS[0]!],
      });
      note(
        "W11",
        `after unlock: ${txs.length} transaction(s): ${txs.map((t) => `${t.call} ${t.status}`).join("; ")}; friend holds ${JSON.stringify(passes)}`,
      );
      check(txs.filter((t) => t.call === "buy")).toHaveLength(1);
    });

    await test.step("W17: a gas limit set too low in Rabby: mined, out of gas, the words say a fee was spent", async () => {
      const [b0, n0] = [await okbOf(), await nonce()];
      const from = (await ps.pub.getBlockNumber()) + 1n;
      await gift(card, FRIENDS[1]!);
      await card.locator(".pass-buy .btn.primary").click();
      await walletAsks("w17-01-low-gas", want, { decide: "confirm", gas: LOW_GAS });
      await check(card.locator(".pass-note")).toBeVisible({ timeout: 240_000 });
      await page.waitForTimeout(1_000);
      const said = await card.locator(".pass-note").innerText();
      await shot(page, "w17-02-said");
      const txs = await txsSince(from, ME, ABIS());
      const spent = b0 - (await okbOf());
      note(
        "W17",
        `low gas ${LOW_GAS}: "${said}"; txs ${txs.map((t) => `${t.call} ${t.status} gas ${t.gas} used ${t.gasUsed} fee ${formatEther(t.fee)}`).join("; ")}; wallet spent ${formatEther(spent)} OKB; nonce +${(await nonce()) - n0}`,
      );
      check(said).toContain("network fee was spent");
      check(txs[0]?.status).toBe("reverted");
      check(spent, "only the fee").toBe(txs[0]!.fee);
    });

    /** a pending transaction's replacement, sent by Rabby's own Speed up / Cancel when it offers one, else by the key */
    const replace = async (how: "speedUp" | "cancel", label: string) => {
      const pool = (await ps.pub.request({ method: "txpool_content" as never, params: [] as never })) as {
        pending: Record<
          string,
          Record<
            string,
            {
              nonce: Hex;
              to: Address;
              input: Hex;
              value: Hex;
              gas: Hex;
              maxFeePerGas?: Hex;
              maxPriorityFeePerGas?: Hex;
              gasPrice?: Hex;
              hash: Hash;
            }
          >
        >;
      };
      const mine_ = Object.entries(pool.pending ?? {}).find(([a]) => a.toLowerCase() === ME.toLowerCase())?.[1] ?? {};
      const pending = Object.values(mine_)[0];
      if (!pending) throw new Error("no pending transaction from the Rabby account");
      // Rabby's own way first: its Transactions page
      const rabby = await ctx.newPage();
      await rabby.goto(`chrome-extension://${rabbyId}/index.html#/history`);
      await rabby.waitForTimeout(4_000);
      await shot(rabby, `${label}-rabby-history`);
      const word = how === "speedUp" ? /^(Speed up|加速)$/ : /^(Cancel|取消)$/;
      const btn = rabby.getByText(word).first();
      let byRabby = false;
      if (await btn.isVisible().catch(() => false)) {
        const box = await btn.boundingBox();
        if (box) await rawClick(rabby, box);
        await rabby.waitForTimeout(2_000);
        await shot(rabby, `${label}-rabby-after-press`);
        if (how === "cancel") {
          const onChain = rabby.getByText(/On-chain Cancel|链上取消/).first();
          const ob = await onChain.boundingBox().catch(() => null);
          if (ob) await rawClick(rabby, ob);
        }
        const popup = await nextPopup(ctx, rabbyId, 20_000);
        if (popup) {
          await popup.waitForTimeout(3_000);
          await shot(popup, `${label}-rabby-replacement-popup`);
          for (let i = 0; i < 3 && !popup.isClosed(); i++) await pressMain(popup, 15);
          byRabby = true;
        }
      }
      await rabby.close();
      const poolAfter = (await ps.pub.request({
        method: "txpool_content" as never,
        params: [] as never,
      })) as typeof pool;
      const now = Object.values(
        Object.entries(poolAfter.pending ?? {}).find(([a]) => a.toLowerCase() === ME.toLowerCase())?.[1] ?? {},
      )[0];
      if (byRabby && now && now.hash !== pending.hash)
        return { byRabby: true, original: pending.hash, replacement: now.hash };
      // the same replacement, signed with the throwaway key Rabby holds
      const wc = createWalletClient({ account: privateKeyToAccount(KEY), transport: http(forkRpc) });
      const fee = BigInt(pending.maxFeePerGas ?? pending.gasPrice ?? "0x3b9aca00") * 3n;
      const tip = BigInt(pending.maxPriorityFeePerGas ?? pending.gasPrice ?? "0x3b9aca00") * 3n;
      const hash = await wc.sendTransaction({
        chain: null,
        nonce: Number(BigInt(pending.nonce)),
        to: how === "speedUp" ? pending.to : ME,
        data: how === "speedUp" ? pending.input : "0x",
        value: how === "speedUp" ? BigInt(pending.value) : 0n,
        gas: how === "speedUp" ? BigInt(pending.gas) : 21_000n,
        maxFeePerGas: fee,
        maxPriorityFeePerGas: tip,
      });
      evidence.harness.push(
        `${label}: Rabby offered no ${how} on its history page; the replacement was signed with the same key (${hash} replaces ${pending.hash})`,
      );
      return { byRabby: false, original: pending.hash, replacement: hash };
    };

    await test.step("W19: a purchase sped up: the game follows the replacing transaction", async () => {
      const from = (await ps.pub.getBlockNumber()) + 1n;
      await setAutomine(false);
      try {
        await gift(card, FRIENDS[1]!);
        await card.locator(".pass-buy .btn.primary").click();
        await walletAsks("w19-01-buy", want, { decide: "confirm" });
        await page.waitForTimeout(3_000);
        const r = await replace("speedUp", "w19-02-speedup");
        note("W19", `speed-up: ${JSON.stringify(r)}`);
        await mine();
      } finally {
        await setAutomine(true);
      }
      await check(card.locator(".pass-note")).toBeVisible({ timeout: 180_000 });
      await page.waitForTimeout(1_500);
      const said = await card.locator(".pass-note").innerText();
      await shot(page, "w19-03-speedup-said");
      const txs = await txsSince(from, ME, ABIS());
      note(
        "W19",
        `speed-up: game says "${said}"; mined ${txs.map((t) => `${t.hash.slice(0, 10)} ${t.call} ${t.status}`).join("; ")}`,
      );
      check(said).toContain("on its way");
    });

    await test.step("W19: a purchase cancelled: never shown as bought", async () => {
      const from = (await ps.pub.getBlockNumber()) + 1n;
      await setAutomine(false);
      try {
        await gift(card, FRIENDS[2]!);
        await card.locator(".pass-buy .btn.primary").click();
        await walletAsks("w19-10-buy", want, { decide: "confirm" });
        await page.waitForTimeout(3_000);
        const r = await replace("cancel", "w19-11-cancel");
        note("W19", `cancel: ${JSON.stringify(r)}`);
        await mine();
      } finally {
        await setAutomine(true);
      }
      await check(card.locator(".pass-note")).toBeVisible({ timeout: 180_000 });
      await page.waitForTimeout(1_500);
      const said = await card.locator(".pass-note").innerText();
      await shot(page, "w19-12-cancel-said");
      const txs = await txsSince(from, ME, ABIS());
      const held = await ps.pub.readContract({
        address: ps.pass,
        abi: seasonPassAbi,
        functionName: "passesOf",
        args: [FRIENDS[2]!],
      });
      note(
        "W19",
        `cancel: game says "${said}"; mined ${txs.map((t) => `${t.call} ${t.status} fee ${formatEther(t.fee)}`).join("; ")}; friend holds ${JSON.stringify(held)}`,
      );
      check(said).not.toContain("on its way");
      check((held as readonly boolean[]).some(Boolean)).toBe(false);
    });

    await test.step("W20: the node gone between signing and the receipt: pending stays pending, then completes", async () => {
      const from = (await ps.pub.getBlockNumber()) + 1n;
      await setAutomine(false);
      let saidDown = "";
      try {
        await gift(card, FRIENDS[3]!);
        await card.locator(".pass-buy .btn.primary").click();
        await walletAsks("w20-01-buy", want, { decide: "confirm" });
        proxyDown = true;
        await mine();
        await page.waitForTimeout(40_000);
        saidDown = (await card.innerText()).replace(/\s+/g, " ");
        await shot(page, "w20-02-node-down");
      } finally {
        proxyDown = false;
        await setAutomine(true);
      }
      note("W20", `40 s with the game's node gone (mined meanwhile): the card says "${saidDown.slice(-260)}"`);
      await check(card.locator(".pass-note")).toBeVisible({ timeout: 180_000 });
      await page.waitForTimeout(1_500);
      const said = await card.locator(".pass-note").innerText();
      await shot(page, "w20-03-node-back");
      const txs = await txsSince(from, ME, ABIS());
      note("W20", `node back: "${said}"; mined ${txs.map((t) => `${t.call} ${t.status}`).join("; ")}`);
      check(saidDown, "nothing claimed while the node was gone").not.toMatch(/Nothing changed|didn't go through/);
      check(said).toContain("on its way");
    });
    await page.close();
  });

  // =================================================================================================================
  test("the account switched mid-session (W10) and a wallet with no BEM (W16)", async () => {
    test.setTimeout(30 * 60_000);
    const page = await home(gameA, "A5", "Momo");
    await sheet(page, "me");
    const founderShop = page.locator(".founder-card.founder-shop");
    const passShop = page.locator(".pass-card.pass-shop");
    const before = {
      founder: (await founderShop.innerText().catch(() => "")).replace(/\s+/g, " "),
      pass: (await passShop.innerText().catch(() => "")).replace(/\s+/g, " "),
      chain: (
        await page
          .locator(".chainpanel.onchain")
          .innerText()
          .catch(() => "")
      ).replace(/\s+/g, " "),
    };
    await shot(page, "w10-01-before");
    note("W10", `as ${ME}: founder card "${before.founder.slice(0, 200)}"; pass card "${before.pass.slice(0, 200)}"`);
    const rabby = await importKey(ctx, rabbyId, KEY2, ME2.slice(0, 8));
    await shot(rabby, "w10-02-rabby-second-account");
    await rabby.close();
    await page.bringToFront();
    await page.waitForTimeout(6_000);
    const accounts = await page.evaluate(async () =>
      (window as unknown as { ethereum: { request: (a: unknown) => Promise<string[]> } }).ethereum.request({
        method: "eth_accounts",
      }),
    );
    const after = {
      founder: (await founderShop.innerText().catch(() => "")).replace(/\s+/g, " "),
      pass: (await passShop.innerText().catch(() => "")).replace(/\s+/g, " "),
      chain: (
        await page
          .locator(".chainpanel.onchain")
          .innerText()
          .catch(() => "")
      ).replace(/\s+/g, " "),
    };
    await founderShop.scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, "w10-03-after-switch-founder");
    await passShop.scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, "w10-04-after-switch-pass");
    note("W10", `Rabby now gives the page ${JSON.stringify(accounts)}`);
    note("W10", `after the switch, founder card "${after.founder.slice(0, 260)}"`);
    note("W10", `after the switch, pass card "${after.pass.slice(0, 260)}"`);
    note("W10", `after the switch, chain panel "${after.chain.slice(0, 260)}"`);
    check(after.pass, "the new account holds no pass: not said to").not.toContain("Your wallet holds this pass");
    check(after.founder, "the new account bought no egg: not refused").not.toContain("as many as one wallet may buy");
    // what a press does now: the pass for "me" goes to whom?
    const meRadio = passShop.getByRole("radio", { name: "Me" });
    if (await meRadio.isVisible().catch(() => false)) await meRadio.click();
    const buyMe = passShop.locator(".pass-buy .btn.primary");
    if (await buyMe.isVisible().catch(() => false)) {
      await buyMe.click();
      const seen = await walletAsks(
        "w10-05-pass-for-me",
        { to: ps.pass, abi: seasonPassAbi as Abi, fn: "buy", value: PASS_PRICE },
        { decide: "reject" },
      );
      note("W10", `pass for "me" pressed after the switch: Rabby showed "${(seen.at(-1) ?? "").slice(0, 200)}"`);
      await page.waitForTimeout(2_000);
      await shot(page, "w10-06-after-press");
      note("W10", `after the press: pass card "${(await passShop.innerText()).replace(/\s+/g, " ").slice(0, 260)}"`);
    } else note("W10", "after the switch the pass card offers no purchase for me");

    await test.step("W16: the item shop and Extras with no BEM", async () => {
      const n0 = await nonce(ME2);
      const lamp = await reach(page, ".itemshop-card:has-text('Star lamp')");
      await lamp.locator(".btn.primary").click();
      const none = await noTxPopup("w16-01-shop", 20_000);
      await page.waitForTimeout(1_500);
      const said = (await page.locator(".itemshop [role=status]").allInnerTexts()).join(" | ");
      await shot(page, "w16-02-shop-said");
      note("W16", `shop with 0 BEM: "${said}"; no transaction popup: ${none}; nonce +${(await nonce(ME2)) - n0}`);
      check(said).toContain("doesn't hold enough BEM");
      const extras = await reach(page, ".extras");
      await extras.locator(".extras-swatch", { hasText: "Sky" }).click();
      await extras.locator(".btn.primary:has-text('Colour it')").first().click();
      const none2 = await noTxPopup("w16-03-extras", 20_000);
      await page.waitForTimeout(1_500);
      const said2 = (await extras.locator("[role=status]").allInnerTexts()).join(" | ");
      await shot(page, "w16-04-extras-said");
      note(
        "W16",
        `Extras name colour with 0 BEM: "${said2.slice(0, 400)}"; no transaction popup: ${none2}; nonce +${(await nonce(ME2)) - n0}`,
      );
      check(await nonce(ME2)).toBe(n0);
      const allowance = await ps.pub.readContract({
        address: bem,
        abi: erc20Abi,
        functionName: "allowance",
        args: [ME2, itemShop],
      });
      note("W16", `allowance(ME2, itemShop) ${allowance}`);
    });
    const back = await switchAccount(ctx, rabbyId, ME);
    await shot(back, "w10-07-switched-back");
    await back.close();
    await page.close();
  });

  // =================================================================================================================
  test("the item shop and Extras: the approve turned down, the purchase turned down after an approve (X05), the allowance left (W21), the price paid (W14)", async () => {
    test.setTimeout(30 * 60_000);
    const page = await home(gameA, "A6", "Momo");
    await sheet(page, "me");
    const allowance = (spender: Address) =>
      ps.pub.readContract({ address: bem, abi: erc20Abi, functionName: "allowance", args: [ME, spender] });
    const lamp = await reach(page, ".itemshop-card:has-text('Star lamp')");
    await shot(page, "x05-30-shop");
    const priceShown = (await lamp.innerText()).replace(/\s+/g, " ");
    note("W14", `shop card: "${priceShown.slice(0, 160)}"`);

    const n0 = await nonce();
    await lamp.locator(".btn.primary").click();
    await walletAsks("x05-31-approve", null, { decide: "reject" });
    await page.waitForTimeout(2_500);
    const said1 = (await page.locator(".itemshop [role=status]").allInnerTexts()).join(" | ");
    await shot(page, "x05-32-approve-rejected");
    note("X05", `shop, the approve rejected: "${said1}"; nonce +${(await nonce()) - n0}`);
    check(await nonce()).toBe(n0);

    const from = (await ps.pub.getBlockNumber()) + 1n;
    await lamp.locator(".btn.primary").click();
    // the approve confirmed (a limit by hand: Rabby's mainnet estimate cannot see the fork's BEM), the purchase turned down
    const p1 = await nextPopup(ctx, rabbyId, 60_000);
    if (!p1) throw new Error("no approve popup");
    await p1.waitForTimeout(3_500);
    await shot(p1, "x05-33-approve-popup");
    await readAlerts(p1);
    await setGasLimitIn(p1, 300_000n);
    for (let i = 0; i < 3 && !p1.isClosed(); i++) await pressMain(p1, 15);
    await walletAsks("x05-34-buy", null, { decide: "reject", wait: 120_000 });
    await page.waitForTimeout(2_500);
    const said2 = (await page.locator(".itemshop [role=status]").allInnerTexts()).join(" | ");
    await shot(page, "x05-35-buy-rejected-after-approve");
    const left = await allowance(itemShop);
    const txs1 = await txsSince(from, ME, ABIS());
    note(
      "X05",
      `shop, approve confirmed then the purchase rejected: "${said2}"; mined ${txs1.map((t) => `${t.call} ${t.status} fee ${formatEther(t.fee)}`).join("; ")}; allowance left ${left}`,
    );
    note("W21", `after an approve and a rejected purchase: allowance(ME, itemShop) ${left}`);

    const from2 = (await ps.pub.getBlockNumber()) + 1n;
    const bem0 = await ps.pub.readContract({ address: bem, abi: erc20Abi, functionName: "balanceOf", args: [ME] });
    await lamp.locator(".btn.primary").click();
    await walletAsks("x05-36-buy-again", null, { decide: "confirm", gas: 400_000n });
    await check(page.locator(".itemshop-card", { hasText: "Star lamp" })).toContainText("In your wallet", {
      timeout: 240_000,
    });
    await shot(page, "x05-37-bought");
    const txs2 = await txsSince(from2, ME, ABIS());
    const bem1 = await ps.pub.readContract({ address: bem, abi: erc20Abi, functionName: "balanceOf", args: [ME] });
    const leftAfter = await allowance(itemShop);
    note("X05", `shop retry: ${txs2.map((t) => `${t.to.slice(0, 10)} ${t.call} ${t.status}`).join("; ")}`);
    note("W21", `after the shop purchase: allowance(ME, itemShop) ${leftAfter}`);
    note("W14", `shop: BEM paid ${bem0 - bem1} (8 decimals) against the card "${priceShown.slice(0, 80)}"`);
    check(leftAfter).toBe(0n);

    const extras = await reach(page, ".extras");
    const from3 = (await ps.pub.getBlockNumber()) + 1n;
    const bemE0 = await ps.pub.readContract({ address: bem, abi: erc20Abi, functionName: "balanceOf", args: [ME] });
    await extras.locator(".extras-swatch", { hasText: "Sky" }).click();
    await extras.locator(".btn.primary:has-text('Colour it')").first().click();
    // each of Extras' popups (the approve, then the purchase) given a limit by hand
    for (let n = 1; n <= 3; n++) {
      const p = await nextPopup(ctx, rabbyId, n === 1 ? 60_000 : 90_000);
      if (!p) break;
      await p.waitForTimeout(3_500);
      await shot(p, `w21-10-extras-popup-${n}`);
      await readAlerts(p);
      if ((await p.getByText(rabbySays("View Raw")).count()) > 0) await setGasLimitIn(p, 400_000n);
      for (let i = 0; i < 3 && !p.isClosed(); i++) await pressMain(p, 15);
    }
    await extras
      .locator("[role=status]", { hasText: /is Sky now|didn't|BEM/ })
      .first()
      .waitFor({ timeout: 120_000 })
      .catch(() => {});
    await page.waitForTimeout(2_000);
    await shot(page, "w21-11-extras-done");
    const txs3 = await txsSince(from3, ME, ABIS());
    const bemE1 = await ps.pub.readContract({ address: bem, abi: erc20Abi, functionName: "balanceOf", args: [ME] });
    note(
      "W21",
      `Extras: ${txs3.map((t) => `${t.to.slice(0, 10)} ${t.call} ${t.status}`).join("; ")}; allowance(ME, extras) ${await allowance(extrasAt)}`,
    );
    note(
      "W14",
      `Extras name colour: BEM paid ${bemE0 - bemE1}; panel "${(await extras.innerText()).replace(/\s+/g, " ").slice(0, 200)}"`,
    );
    check(await allowance(extrasAt)).toBe(0n);
    await page.close();
  });

  // =================================================================================================================
  test("the keepsake: the save turned down (X05), too little OKB (W15), the keepsake turned down (X05), made with the page closed (W18)", async () => {
    test.setTimeout(40 * 60_000);
    let page = await home(gameB, "B4", "Ember");
    await moveClock(ps.pub, 31);
    await page.reload();
    await page
      .locator(".party-modal")
      .waitFor({ timeout: 120_000 })
      .catch(() => {});
    if (await page.locator(".party-modal").count()) await page.locator(".party-modal .btn.primary").click();
    await dismiss(page);
    await sheet(page, "me");
    const save_ = page.locator(".chainpanel.onchain [data-hint=keep]").first();
    await save_.scrollIntoViewIfNeeded();
    await shot(page, "x05-40-save-row");
    const n0 = await nonce();
    await save_.click();
    await walletAsks(
      "x05-41-save",
      { to: registry, abi: petRegistryAbi as Abi, fn: "checkpoint", value: 0n },
      { decide: "reject" },
    );
    await page.waitForTimeout(2_500);
    await shot(page, "x05-42-save-rejected");
    note(
      "X05",
      `save a day rejected: "${(await page.locator(".chainpanel.onchain [role=alert]").allInnerTexts()).join(" | ")}"; nonce +${(await nonce()) - n0}`,
    );
    check(await nonce()).toBe(n0);
    await save_.click();
    await walletAsks(
      "x05-43-save",
      { to: registry, abi: petRegistryAbi as Abi, fn: "checkpoint", value: 0n },
      { decide: "confirm", gas: HAND_GAS },
    );
    await page.waitForTimeout(8_000);
    await shot(page, "x05-44-saved");

    const row = page.locator(".ks-row").last();
    const make = row.locator(".ks-day.is-ready .btn.primary");
    await make.scrollIntoViewIfNeeded();
    const go = async () => {
      await make.click();
      await page.locator(".fam-modal").waitFor();
      await page.waitForTimeout(800);
      await page.locator(".fam-modal .btn.primary").click();
    };

    await test.step("W15: 0.04 OKB held for a 0.05 OKB keepsake", async () => {
      await setOkb(ME, 4n * 10n ** 16n);
      const n1 = await nonce();
      await go();
      const none = await noTxPopup("w15-20-keepsake", 15_000);
      await page.waitForTimeout(2_000);
      const said = (await row.innerText()).replace(/\s+/g, " ");
      await shot(page, "w15-21-keepsake-said");
      note("W15", `keepsake with 0.04 OKB: "${said}"; no transaction popup: ${none}`);
      check(said).toContain("doesn't hold enough OKB");
      check(await nonce()).toBe(n1);
      await setOkb(ME, 10n * OKB);
    });

    await test.step("X05: the keepsake turned down", async () => {
      const n1 = await nonce();
      await go();
      await walletAsks(
        "x05-50-keepsake",
        { to: ps.keepsakes, abi: keepsakesAbi as Abi, fn: "make", value: KEEPSAKE_PRICE },
        { decide: "reject" },
      );
      await page.waitForTimeout(2_500);
      const said = (await row.innerText()).replace(/\s+/g, " ");
      await shot(page, "x05-51-keepsake-rejected");
      note("X05", `keepsake rejected: "${said}"`);
      check(said).toContain("Nothing was signed");
      check(await nonce()).toBe(n1);
    });

    await test.step("W18: the keepsake signed, the page closed before the receipt", async () => {
      await setAutomine(false);
      const from = (await ps.pub.getBlockNumber()) + 1n;
      try {
        await go();
        await walletAsks(
          "w18-40-keepsake",
          { to: ps.keepsakes, abi: keepsakesAbi as Abi, fn: "make", value: KEEPSAKE_PRICE },
          { decide: "confirm", closeAfter: page },
        );
        await mine();
      } finally {
        await setAutomine(true);
      }
      const txs = await txsSince(from, ME, ABIS());
      note("W18", `keepsake signed then closed: ${txs.map((t) => `${t.call} ${t.status}`).join("; ")}`);
      note("W17", `O18 replay: keepsake make gas limit ${txs[0]?.gas}, used ${txs[0]?.gasUsed}, ${txs[0]?.status}`);
      note(
        "W14",
        `keepsake: confirm said 0.05 OKB; tx value ${formatEther(txs[0]?.value ?? 0n)}; fee ${formatEther(txs[0]?.fee ?? 0n)}`,
      );
      page = await open(gameB, "B5", "stage");
      await sheet(page, "me");
      const r = page.locator(".ks-row").last();
      await r.scrollIntoViewIfNeeded();
      await page.waitForTimeout(5_000);
      await shot(page, "w18-41-keepsake-next-visit");
      const text = (await r.innerText()).replace(/\s+/g, " ");
      note("W18", `keepsake: next visit row "${text}"`);
      check(text).toMatch(/See keepsake #\d+/);
      await page.close();
    });
  });

  // =================================================================================================================
  test("two wallet extensions at once (W12): which one the game asks", async ({ run }) => {
    test.setTimeout(15 * 60_000);
    const OKX_EXT = process.env.LINGXI_OKX_EXT;
    test.skip(!OKX_EXT, "LINGXI_OKX_EXT names the unpacked OKX Wallet extension");
    const both = await chromium.launchPersistentContext(join(run.dir, "batch7", "two-wallets"), {
      headless: false,
      viewport: { width: 1280, height: 800 },
      args: [`--disable-extensions-except=${RABBY_EXT},${OKX_EXT}`, `--load-extension=${RABBY_EXT},${OKX_EXT}`],
    });
    try {
      await new Promise((r) => setTimeout(r, 6_000));
      const exts = both.serviceWorkers().map((w) => w.url().split("/")[2]);
      const page = await both.newPage();
      // first-run tabs the extensions open themselves are closed, as a player closes them (the game's tab opened first,
      // so the window never runs out of tabs)
      for (const p of both.pages()) if (p.url().startsWith("chrome-extension://")) await p.close().catch(() => {});
      await page.addInitScript(
        `localStorage.setItem('lingxi.reveal.v1','1'); localStorage.setItem('lingxi.lang','en');`,
      );
      await page.goto(`${gameA}/play.html`);
      await page.locator(".hatch").first().waitFor({ timeout: 120_000 });
      await page.locator("div[data-prerender]").waitFor({ state: "detached", timeout: 60_000 });
      const providers = await page.evaluate(() => {
        const w = window as unknown as Record<string, Record<string, unknown> | undefined>;
        const calls: string[] = [];
        (window as unknown as { __calls: string[] }).__calls = calls;
        for (const name of ["okxwallet", "ethereum"]) {
          const p = w[name] as { request?: (a: { method: string }) => Promise<unknown> } | undefined;
          if (p?.request) {
            const orig = p.request.bind(p);
            p.request = (a: { method: string }) => (calls.push(`${name}:${a.method}`), orig(a));
          }
        }
        return {
          okxwallet: !!w.okxwallet,
          ethereum: !!w.ethereum,
          ethereumIsRabby: !!w.ethereum?.isRabby,
          ethereumIsOkx: !!(w.ethereum?.isOkxWallet ?? w.ethereum?.isOKExWallet),
          sameObject: w.okxwallet === w.ethereum,
        };
      });
      await shot(page, "w12-01-two-wallets-card");
      const pagesBefore = both.pages().length;
      // the egg screen's holder check asks the wallet for its address (network.ts walletAddress, through injected())
      await page.getByRole("button", { name: "Check my wallet" }).first().click();
      await page.waitForTimeout(8_000);
      const opened = both
        .pages()
        .slice(pagesBefore)
        .map((p) => p.url());
      for (const p of both.pages())
        if (p.url().startsWith("chrome-extension://"))
          await shot(p, `w12-02-opened-${p.url().split("/")[2]!.slice(0, 6)}`);
      const calls = await page.evaluate(() => (window as unknown as { __calls: string[] }).__calls);
      await shot(page, "w12-03-game");
      const card = (await page.locator("body").innerText()).replace(/\s+/g, " ");
      note(
        "W12",
        `extensions ${JSON.stringify(exts)}; providers ${JSON.stringify(providers)}; requests ${JSON.stringify(calls)}; windows opened ${JSON.stringify(opened)}; card "${card.slice(-240)}"`,
      );
    } finally {
      await both.close().catch(() => {});
    }
  });
});
