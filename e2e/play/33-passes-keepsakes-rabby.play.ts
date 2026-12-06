/**
 * Journey 33, the season pass and the growing-up keepsakes with a real wallet (BUILD-STATUS 403 done check 9, 404 done
 * check 8; QA_MASTER_GUIDE Parts 7 and 10), as journey 32 does it for the founder eggs. SeasonPass and Keepsakes are
 * deployed on the suite's fork by their own scripts (helpers/passes.ts, `--dry`), a server is started against that
 * deployment, and the game is served twice without a built-in key, as a player gets it: once with the server (the
 * pass, the courtyard) and once without one, so its clock is X Layer's latest block and moving the fork's clock moves
 * the pet's days (the keepsake), never an edited pet.
 *
 * As a player, with Rabby (a throwaway key, test account 5, funded only on the fork):
 *   - a pass purchase turned down in Rabby: the game says nothing was signed, and nothing is taken, not even gas;
 *   - this season's pass bought for this wallet: Rabby's popup photographed before it is confirmed, and it must say X
 *     Layer, the SeasonPass address and exactly 0.1 OKB, its raw call `buy`; then the chain is read back (the edition
 *     held, the five pieces on OutfitMarketV2, the contract's balance, the decoded Bought event), and the pieces are
 *     looked for in the wardrobe, on the Decorate shelf and in the courtyard;
 *   - a pass bought for a friend's address, read back as the friend's;
 *   - a pet kept with the wallet, the fork's clock moved past day 30, the day saved, and its 满月 keepsake made: the popup
 *     must say the Keepsakes address, exactly 0.05 OKB and `make`; read back (made(petId, 30), ownerOf, page), its page
 *     and its frame seen.
 * The pass purchase and the keepsake making are recorded frame by frame (helpers/frames.ts) and every frame checked.
 * Then the screens as pictures, from the same wallet games: 390x844 and 1440x900, English and Chinese, light and dark:
 * the season sheet, the pass card, the courtyard, the keepsake row and the keepsake page.
 * Evidence: qa/play/<today>/passes-keepsakes.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Page } from "@playwright/test";
import {
  type Abi,
  type Address,
  type Hash,
  decodeFunctionData,
  formatEther,
  hexToString,
  parseAbi,
  parseEventLogs,
  toFunctionSelector,
  toHex,
} from "viem";
import { keepsakesAbi } from "../../packages/chain/src/keepsakesAbi";
import { petLookAbi } from "../../packages/chain/src/lookAbi";
import { petRegistryAbi } from "../../packages/chain/src/registryAbi";
import { seasonPassAbi } from "../../packages/chain/src/seasonPassAbi";
import { testAccount } from "../harness/run";
import { answers, freePort, start, stop, waitFor, type Started } from "../harness/procs";
import { dismiss, expect, sheet } from "../fixtures";
import { type Passes, moveClock, startPasses } from "../helpers/passes";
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
import { test } from "./play";

/** the look the wallet journey is played in (LINGXI_RABBY_LOOK, helpers/rabby.ts); the default keeps its first folder */
const LOOK = walletLook();
const DAY = join(__dirname, "..", "..", "..", "qa", "play", new Date().toISOString().slice(0, 10));
const OUT = isDefaultLook(LOOK)
  ? join(DAY, "passes-keepsakes")
  : join(DAY, "rabby-looks", `passes-keepsakes-${walletLookName(LOOK)}`);
/** the game's words in the look's language */
const W = (en: string, zh: string) => (LOOK.lang === "zh" ? zh : en);
/** the pets' names as a player of that language gives them */
const PIP = W("Pip", "皮皮");
const BAO = W("Bao", "包包");
const ACCOUNT = testAccount(5);
const ME = ACCOUNT.address;
const KEY = toHex(ACCOUNT.getHdKey().privateKey!);
/** the friend a pass is given to: a test account no game or server here signs with */
const FRIEND = testAccount(6).address;
const PASS_PRICE = 10n ** 17n;
const KEEPSAKE_PRICE = 5n * 10n ** 16n;
const SEASONS = ["blossom", "lantern", "harvest", "frost"] as const;
/**
 * Gas limits set in Rabby (FINDINGS F10: on a fork Rabby estimates against mainnet, where these contracts and this pet
 * do not exist). The fork measured SeasonPass.buy 319,235 and Keepsakes.make 200,429; a checkpoint of a fork-only pet
 * is given room. The keep (a hatch) is estimated fine on mainnet and is left to Rabby, as in journey 32.
 */
const GAS = { pass: 600_000n, keepsake: 600_000n, registry: 2_000_000n } as const;
const short = (a: string) => `${a.slice(0, 8)}...${a.slice(-6)}`.toLowerCase();
const marketAbi = parseAbi(["function balanceOf(address, uint256) view returns (uint256)"]);

let ps: Passes;
let snapshot: string | null = null;
const games: Started[] = [];
const ports: number[] = [];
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
const save = () =>
  writeFileSync(
    join(OUT, "evidence.json"),
    JSON.stringify(evidence, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2),
  );

// the evidence is the journey's own (popups, chain reads, frames, pictures): Playwright's trace of a run whose wallet
// browser it did not launch failed at the end, after every step had passed, writing a truncated zip (run 5, P47-8)
test.use({ trace: "off" });

test.describe("journey 33: the season pass and the keepsakes with a real wallet", () => {
  test.skip(!!process.env.LINGXI_PLAY_SITE, "the fork only: a wallet extension pays gas");

  test.beforeAll(async ({ run }) => {
    test.setTimeout(40 * 60_000);
    mkdirSync(OUT, { recursive: true });
    ports.push(await freePort(), await freePort());
    // the server answers the wallet game that uses it; the other is served with no server at all
    ps = await startPasses(run, { wallets: [], origins: [`http://localhost:${ports[0]}`] });
    await ps.pub.request({ method: "anvil_setCode" as never, params: [ME, "0x"] as never });
    await ps.pub.request({ method: "anvil_setBalance" as never, params: [ME, toHex(10n * 10n ** 18n)] as never });
    const vite = join(__dirname, "..", "..", "apps", "web", "node_modules", "vite", "bin", "vite.js");
    for (const [i, port] of ports.entries()) {
      const api = i === 0 ? ps.api! : "";
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        LINGXI_E2E: "1",
        LINGXI_VITE_CACHE: join(run.dir, "passes", `vite-cache-wallet-${port}`),
        VITE_CHAIN: "rehearsal",
        VITE_RPC: run.fork.rpc,
        VITE_API_URL: api,
        VITE_LIVE_URL: api ? `${api.replace("http", "ws")}/live` : "",
        VITE_SEASON_PASS: ps.pass,
        VITE_SEASON_PASS_BLOCK: String(ps.passBlock),
        VITE_SEASON_ITEMS: JSON.stringify(ps.items),
        VITE_KEEPSAKES: ps.keepsakes,
        VITE_KEEPSAKES_BLOCK: String(ps.keepsakesBlock),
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
          log: join(run.dir, "passes", `wallet-game-${port}.log`),
        },
      );
      games.push(g);
      await waitFor(`the wallet game on ${port}`, () => answers(`http://localhost:${port}/play.html`), 120_000, g.log);
    }
  });

  test.afterAll(async () => {
    save();
    // the fork back where it was, its clock at now, for anything run after this journey
    if (snapshot) await ps.pub.request({ method: "evm_revert" as never, params: [snapshot] as never }).catch(() => {});
    if (ps) {
      await ps.pub
        .request({ method: "evm_setTime" as never, params: [Math.floor(Date.now() / 1000)] as never })
        .catch(() => {});
      await ps.pub.request({ method: "evm_mine" as never, params: [] as never }).catch(() => {});
    }
    for (const g of games) stop(g);
    for (const p of [...(ps?.procs ?? [])].reverse()) stop(p);
  });

  test("a pass for me and for a friend, a refusal, and a 满月 keepsake with Rabby; every popup checked, every outcome read from the chain", async ({
    run,
  }) => {
    test.setTimeout(90 * 60_000);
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
    const { ctx, id } = await launchRabby(join(run.dir, "passes", `rabby-profile-${walletLookName(LOOK)}`), LOOK);
    const watch = (p: Page) => {
      p.on("console", (m) => m.type() === "error" && evidence.errors.push(`${p.url()}: ${m.text().slice(0, 240)}`));
      p.on("pageerror", (e) => evidence.errors.push(`${p.url()}: ${e.message.slice(0, 240)}`));
    };
    const { registry, look } = JSON.parse(readFileSync(join(run.dir, "passes", "deployment.json"), "utf8")) as {
      registry: Address;
      look: Address;
    };
    const market = await ps.pub.readContract({ address: ps.pass, abi: seasonPassAbi, functionName: "market" });

    try {
      await setUpRabby(ctx, id, { key: KEY, addressStart: ME.slice(0, 8), rpc: run.fork.rpc, shot });

      // ---- what the chain says ---------------------------------------------------------------------------------
      const season =
        SEASONS[await ps.pub.readContract({ address: ps.pass, abi: seasonPassAbi, functionName: "seasonNow" })]!;
      const pieces = Object.values(ps.items[season] ?? {}).map(BigInt);
      evidence.notes.push(`season on chain: ${season}; its five pieces: ${pieces.join(", ")}`);
      expect(pieces, "the season's edition has five pieces").toHaveLength(5);
      const passNow = async (label: string, who: Address = ME) => {
        const [passes, held, wallet, copies] = await Promise.all([
          ps.pub.readContract({ address: ps.pass, abi: seasonPassAbi, functionName: "passesOf", args: [who] }),
          ps.pub.getBalance({ address: ps.pass }),
          ps.pub.getBalance({ address: ME }),
          Promise.all(
            pieces.map((p) =>
              ps.pub.readContract({ address: market, abi: marketAbi, functionName: "balanceOf", args: [who, p] }),
            ),
          ),
        ]);
        const s = {
          label,
          who,
          passes: (passes as readonly boolean[]).map((b, i) => (b ? SEASONS[i] : null)).filter(Boolean),
          copies,
          contractOkb: formatEther(held),
          held,
          walletOkb: formatEther(wallet),
          wallet,
        };
        evidence.chain.push(s);
        return s;
      };
      /** every transaction to `to` since `from`: receipt, call and events, decoded with `abi` */
      const decodedSince = async (to: Address, abi: Abi, from: bigint) => {
        const head = await ps.pub.getBlockNumber();
        const out = [];
        for (let b = from; b <= head; b++) {
          const block = await ps.pub.getBlock({ blockNumber: b, includeTransactions: true });
          for (const tx of block.transactions) {
            if (typeof tx === "string" || tx.to?.toLowerCase() !== to.toLowerCase()) continue;
            const rc = await ps.pub.getTransactionReceipt({ hash: tx.hash as Hash });
            const call = decodeFunctionData({ abi, data: tx.input });
            const events = parseEventLogs({ abi, logs: rc.logs }).map((e) => ({
              event: (e as { eventName: string }).eventName,
              args: (e as { args: unknown }).args,
            }));
            out.push({
              hash: tx.hash,
              status: rc.status,
              from: tx.from,
              value: tx.value,
              call: call.functionName,
              args: call.args,
              events,
              gasLimit: tx.gas,
              gasUsed: rc.gasUsed,
            });
          }
        }
        evidence.chain.push({ to, decoded: out });
        return out;
      };

      // ---- Rabby's popups --------------------------------------------------------------------------------------
      type Want = { to: Address; abi: Abi; fn: string; value: bigint; name: string; gas?: bigint };
      /**
       * The popups one action opens, each photographed before anything is pressed: a connection is accepted (its alert
       * read first); the first transaction checked against what the game promised (network, contract, call, value),
       * then confirmed with the gas limit set, or turned down. Any further transaction is photographed, checked to go
       * to the same contract and confirmed.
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
            "Simulation Failed",
            "Unknown Signature Type",
            "Contract Call",
            "Send Token",
          ).test(text);
          if (!isTx) {
            evidence.popups.push({ label, n, kind: "other", text: text.slice(0, 400) });
            if (await readAlerts(popup)) await shot(popup, `${label}-popup-${n}-alert-read`);
            await pressMain(popup);
            continue;
          }
          const first = !checked;
          checked = true;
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
          evidence.popups.push({
            label,
            n,
            kind: "transaction",
            want: { to: want.to, fn: want.fn, value: want.value.toString() },
            text: text.slice(0, 600),
            raw,
          });
          const all = `${text} ${raw}`.toLowerCase();
          expect.soft(text, `${label} popup ${n}: Rabby names X Layer`).toMatch(/X Layer/);
          expect.soft(all, `${label} popup ${n}: the contract is ${want.name} ${want.to}`).toContain(short(want.to));
          if (first) {
            const sel = toFunctionSelector(
              (want.abi as readonly { type: string; name?: string }[]).find(
                (x) => x.type === "function" && x.name === want.fn,
              ) as never,
            );
            expect.soft(all, `${label}: the call is ${want.name}.${want.fn} (${sel})`).toContain(sel.slice(2));
            if (want.value > 0n) {
              expect
                .soft(text, `${label}: Rabby shows exactly ${formatEther(want.value)} OKB leaving`)
                .toMatch(new RegExp(`-?\\s*${formatEther(want.value).replace(".", "\\.")}0*\\s*OKB`));
              expect.soft(all, `${label}: the raw value is ${toHex(want.value)}`).toContain(toHex(want.value).slice(2));
            } else {
              expect
                .soft(text, `${label}: no OKB leaves the wallet beyond gas`)
                .not.toMatch(/-\s*0?\.\d*[1-9][\d]*\s*OKB/);
            }
          }
          if (decide === "reject" && first) {
            await pressCancel(popup);
            await shot(popup, `${label}-popup-${n}-after-cancel`);
            break;
          }
          await readAlerts(popup);
          if (want.gas) await setGasLimit(popup, `${label}-popup-${n}`, want.gas);
          for (let i = 0; i < 3 && !popup.isClosed(); i++) await pressMain(popup, 15);
        }
        expect(checked, `${label}: Rabby asked for a transaction`).toBe(true);
      };
      const setGasLimit = async (popup: Page, name: string, gas: bigint) => {
        await popup.getByText(rabbySays("Advanced Settings")).first().click();
        const input = popup.locator("input.popup-input").first();
        await input.waitFor({ timeout: 10_000 });
        await input.click();
        await popup.keyboard.press("Control+A");
        await popup.keyboard.type(String(gas), { delay: 20 });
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

      // ---- the games -------------------------------------------------------------------------------------------
      const open = async (port: number) => {
        const page = await ctx.newPage();
        watch(page);
        await page.setViewportSize(WALLET_VIEWPORT[LOOK.size]);
        // English unless a picture asked for another language; Chinese comes from the browser's language, as a new
        // player's game chooses it
        await page.addInitScript(
          LOOK.lang === "en"
            ? `if (location.protocol.startsWith("http")) { localStorage.setItem('lingxi.reveal.v1','1'); if (!localStorage.getItem('lingxi.lang')) localStorage.setItem('lingxi.lang','en'); }`
            : `if (location.protocol.startsWith("http")) { localStorage.setItem('lingxi.reveal.v1','1'); }`,
        );
        await page.goto(`http://localhost:${port}/play.html`);
        await page.locator(".hatch").first().waitFor({ timeout: 120_000 });
        await page.locator("div[data-prerender]").waitFor({ state: "detached", timeout: 60_000 });
        expect(await page.evaluate(() => document.documentElement.lang), "the game speaks the look's language").toMatch(
          LOOK.lang === "zh" ? /^zh/ : /^en/,
        );
        return page;
      };
      const hatch = async (page: Page, name: string) => {
        await page.locator("#pet-name").fill("");
        await page.locator("#pet-name").pressSequentially(name, { delay: 40 });
        await page.click(".hatch-go");
        await page.locator(".stage").waitFor({ timeout: 60_000 });
        await page.waitForTimeout(1_200);
        await dismiss(page);
      };
      const record = async (page: Page, name: string, petName: string) => {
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
      const PASS: Omit<Want, "value"> = {
        to: ps.pass,
        abi: seasonPassAbi as Abi,
        fn: "buy",
        name: "SeasonPass",
        gas: GAS.pass,
      };

      // ---- pictures: two sizes, both languages, light and dark ----------------------------------------------
      const pics = join(OUT, "pictures");
      mkdirSync(pics, { recursive: true });
      type Look = { size: "phone" | "desktop"; scheme: "light" | "dark"; lang: "en" | "zh" };
      const LOOKS: Look[] = (["phone", "desktop"] as const).flatMap((size) =>
        (["light", "dark"] as const).flatMap((scheme) =>
          (["en", "zh"] as const).map((lang) => ({ size, scheme, lang })),
        ),
      );
      const picture = (l: Look, what: string) => join(pics, `${l.size}-${l.scheme}-${l.lang}-${what}.png`);
      const dress = async (p: Page, l: Look) => {
        await p.setViewportSize(l.size === "phone" ? { width: 390, height: 844 } : { width: 1440, height: 900 });
        await p.emulateMedia({ colorScheme: l.scheme });
        await p.evaluate((lang) => localStorage.setItem("lingxi.lang", lang), l.lang);
        await p.reload();
        await p.locator(".stage").waitFor({ timeout: 120_000 });
        await p.waitForTimeout(1_500);
        await dismiss(p);
      };

      // ---- the pass ---------------------------------------------------------------------------------------------
      const page = await open(ports[0]!);
      await hatch(page, PIP);
      await page.locator(".season-open").click();
      const card = page.locator(".pass-card");
      await expect(card).toContainText(W("0.1 OKB, once", "0.1 OKB，一次"), { timeout: 120_000 });
      await shot(page, "10-season-sheet");
      const before = await passNow("before");
      expect(before.passes, "the wallet holds no pass yet").toEqual([]);

      await test.step("a purchase turned down in Rabby: the game says so, and nothing is taken", async () => {
        await card.locator(".pass-buy .btn.primary").click();
        await walletAsks("11-pass-rejected", { ...PASS, value: PASS_PRICE }, "reject");
        await expect(card.locator(".pass-note.bad")).toContainText(
          W("Nothing was signed, so nothing changed.", "没有签名，所以什么都没变。"),
          {
            timeout: 60_000,
          },
        );
        await shot(page, "12-pass-rejected");
        const after = await passNow("after the rejected purchase");
        expect(after.held).toBe(before.held);
        expect(after.wallet, "not even gas: nothing was sent").toBe(before.wallet);
        expect(after.passes).toEqual([]);
      });

      await test.step("this season's pass bought at the price shown, checked in Rabby, read back from the chain", async () => {
        const from = (await ps.pub.getBlockNumber()) + 1n;
        const done = await record(page, "pass-buy", PIP);
        await card.locator(".pass-buy .btn.primary").click();
        await walletAsks("13-pass-buy", { ...PASS, value: PASS_PRICE }, "confirm");
        await expect(card.locator(".pass-note.ok")).toContainText(W("is yours for good", "季票永远是你的了"), {
          timeout: 300_000,
        });
        await done();
        await shot(page, "14-pass-bought");
        const after = await passNow("after buying the pass");
        expect(after.held - before.held, "the contract holds exactly 0.1 OKB more").toBe(PASS_PRICE);
        expect(after.passes, "the wallet holds this season's pass").toEqual([season]);
        expect(after.copies, "one copy of each of the five pieces").toEqual(pieces.map(() => 1n));
        const txs = await decodedSince(ps.pass, seasonPassAbi as Abi, from);
        expect(txs).toHaveLength(1);
        expect(txs[0]).toMatchObject({ status: "success", call: "buy", value: PASS_PRICE });
        expect(txs[0]!.from.toLowerCase()).toBe(ME.toLowerCase());
        const bought = txs[0]!.events.find((e) => e.event === "Bought")?.args as {
          buyer: Address;
          to: Address;
          paid: bigint;
        };
        expect(bought.buyer.toLowerCase()).toBe(ME.toLowerCase());
        expect(bought.to.toLowerCase()).toBe(ME.toLowerCase());
        expect(bought.paid).toBe(PASS_PRICE);
        evidence.notes.push(`pass buy gas: limit ${txs[0]!.gasLimit}, used ${txs[0]!.gasUsed}`);
        await expect(card.locator(".pass-held")).toContainText(
          W("Your wallet holds this pass", "你的钱包已经有这张季票了"),
        );
      });

      await test.step("a pass bought for a friend's address, read back as the friend's", async () => {
        const was = await passNow("before the friend's pass");
        const friendWas = await passNow("the friend before", FRIEND);
        expect(friendWas.passes).toEqual([]);
        const from = (await ps.pub.getBlockNumber()) + 1n;
        await card.locator(".pass-held .link").click();
        await card.locator(".pass-friend input").fill(FRIEND);
        await shot(page, "15-friend-address");
        await card.locator(".pass-buy .btn.primary").click();
        await walletAsks("16-pass-friend", { ...PASS, value: PASS_PRICE }, "confirm");
        await expect(card.locator(".pass-note.ok")).toContainText(W("is on its way to", "季票已经送到"), {
          timeout: 300_000,
        });
        await shot(page, "17-friend-bought");
        const friend = await passNow("the friend after", FRIEND);
        expect(friend.passes).toEqual([season]);
        expect(friend.copies).toEqual(pieces.map(() => 1n));
        const mine = await passNow("after the friend's pass");
        expect(mine.held - was.held).toBe(PASS_PRICE);
        expect(mine.copies, "the buyer's own copies are unchanged").toEqual(was.copies);
        const [tx] = await decodedSince(ps.pass, seasonPassAbi as Abi, from);
        expect(tx).toMatchObject({ status: "success", call: "buy", value: PASS_PRICE });
        expect((tx!.args as readonly unknown[])[1]).toBe(FRIEND);
      });

      await test.step("the pieces in the wardrobe and on the Decorate shelf, and the courtyard", async () => {
        await page.keyboard.press("Escape");
        await page.waitForTimeout(600);
        // plan 47 B1 (T15): the season sheet opened from the home's season line and closed by its own button
        {
          const done = await record(page, "season-sheet-open-close", PIP);
          await page.locator(".season-open").click();
          await page.locator(".pass-card .pass-held").waitFor({ timeout: 120_000 });
          await page.waitForTimeout(1_500);
          await page.locator(".sheet .shead .round-btn").last().click();
          await page.locator(".pass-card").waitFor({ state: "detached", timeout: 30_000 });
          await done();
        }
        await sheet(page, "me");
        const chip = page.locator(".wd-season .wd-chip").first();
        await chip.scrollIntoViewIfNeeded();
        await shot(page, "18-wardrobe-season");
        await chip.click();
        await expect(page.locator(".wd-title")).toContainText(/Blossom watcher|Lantern bearer|赏花人|提灯人/);
        await shot(page, "19-wardrobe-worn");
        await page.keyboard.press("Escape");
        const yard = page.locator(".room-act", { hasText: W("Courtyard", "小院") });
        await yard.waitFor({ timeout: 120_000 });
        const intoYard = await record(page, "courtyard-open", PIP);
        await yard.click();
        await expect(page.locator(".room-name")).toContainText(W("Courtyard", "小院"));
        await intoYard();
        await shot(page, "20-courtyard");
        const placing = await record(page, "courtyard-place", PIP);
        await page.locator(".room-act", { hasText: W("Decorate", "布置") }).click();
        const piece = page
          .locator(".decor-piece")
          .filter({ hasText: /Blossom branch vase|Lantern string|瓶插花枝|灯笼串/ })
          .first();
        await piece.waitFor({ timeout: 60_000 });
        await shot(page, "21-decorate-shelf");
        await piece.click();
        const box = await page.locator(".stage").boundingBox();
        if (!box) throw new Error("the room is not on the screen");
        await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.62);
        await expect(page.locator(".decor-count")).toContainText(W("Courtyard 1 of 8", "小院 1/8"));
        await page.locator(".decor-bar .btn.primary").first().click();
        // a placement is saved through the server, never a transaction: any popup here is a finding
        const popup = await nextPopup(ctx, id, 6_000);
        if (popup) {
          evidence.notes.push(
            `a wallet popup opened on saving the courtyard: ${(await popupText(popup)).slice(0, 300)}`,
          );
          await shot(popup, "22-courtyard-save-popup");
          await pressCancel(popup);
        }
        await page.waitForTimeout(1_500);
        await placing();
        await shot(page, "22-courtyard-placed");
        const room = await page.evaluate(() => JSON.parse(localStorage.getItem("lingxi.world.v1") ?? "{}").room);
        expect(room, "to the pet's mind the courtyard is still Home").toBe(65);
      });

      // ---- pictures of the pass, before the fork's clock moves (the chain's season must be the game's) ---------
      await test.step("the season sheet, the pass card and the courtyard as pictures in eight looks", async () => {
        for (const l of LOOKS) {
          await dress(page, l);
          await page.locator(".season-open").click();
          const c = page.locator(".pass-card");
          await c.locator(".pass-held, .pass-buy").first().waitFor({ timeout: 120_000 });
          await page.waitForTimeout(800);
          await page.screenshot({ path: picture(l, "01-season-sheet") });
          // the card is taller than a phone's sheet: pictured from its top and at its end, as a player scrolls it
          await c.evaluate((el) => el.scrollIntoView({ block: "start" }));
          await page.waitForTimeout(500);
          await page.screenshot({ path: picture(l, "02-pass-card") });
          await c.locator(".pass-fine").evaluate((el) => el.scrollIntoView({ block: "end" }));
          await page.waitForTimeout(500);
          await page.screenshot({ path: picture(l, "02b-pass-card-end") });
          await page.keyboard.press("Escape");
          await page.waitForTimeout(500);
          const yard = page.locator(".room-act", { hasText: /Courtyard|小院/ });
          await yard.waitFor({ timeout: 120_000 });
          await yard.click();
          await page.locator(".room-name").waitFor();
          await page.waitForTimeout(1_000);
          await page.screenshot({ path: picture(l, "03-courtyard") });
          await page.locator(".room-act", { hasText: /Back inside|回屋里/ }).click();
        }
      });

      // ---- the keepsake -----------------------------------------------------------------------------------------
      const page2 = await open(ports[1]!);
      await hatch(page2, BAO);
      let pet = 0n;
      await test.step("the pet kept with the wallet (PetRegistry), checked in Rabby", async () => {
        await sheet(page2, "me");
        const keep = page2.locator(".chainpanel.onchain [data-hint=keep]").last();
        await keep.scrollIntoViewIfNeeded();
        await shot(page2, "30-keep");
        await keep.click();
        await walletAsks(
          "31-keep",
          { to: registry, abi: petRegistryAbi as Abi, fn: "hatch", value: 0n, name: "PetRegistry" },
          "confirm",
        );
        await expect(page2.locator(".chainpanel.onchain .chain-row")).toBeVisible({ timeout: 300_000 });
        pet = BigInt(
          await page2.evaluate(
            () =>
              Object.values(
                JSON.parse(localStorage.getItem("lingxi.chain.v2") ?? "{}") as Record<string, { petId?: string }>,
              ).find((r) => r?.petId)!.petId!,
          ),
        );
        const owner = await ps.pub.readContract({
          address: registry,
          abi: petRegistryAbi,
          functionName: "ownerOf",
          args: [pet],
        });
        expect(owner.toLowerCase(), "kept, owned by the Rabby account").toBe(ME.toLowerCase());
        const row = page2.locator(".ks-row").last();
        await expect(row).toContainText(W("Keepsake opens on X Layer", "纪念在 X Layer 上"), { timeout: 60_000 });
        await shot(page2, "32-kept-keepsake-not-yet");
      });

      await test.step("31 days on (the fork's clock), the party, the day saved with Rabby", async () => {
        snapshot = (await ps.pub.request({ method: "evm_snapshot" as never, params: [] as never })) as string;
        await moveClock(ps.pub, 31);
        await page2.reload();
        await page2.locator(".party-modal").waitFor({ timeout: 120_000 });
        await shot(page2, "33-party");
        await page2.locator(".party-modal .btn.primary").click();
        await dismiss(page2);
        await sheet(page2, "me");
        const save = page2.locator(".chainpanel.onchain [data-hint=keep]").first();
        await save.scrollIntoViewIfNeeded();
        const from = (await ps.pub.getBlockNumber()) + 1n;
        await save.click();
        await walletAsks(
          "34-save",
          {
            to: registry,
            abi: petRegistryAbi as Abi,
            fn: "checkpoint",
            value: 0n,
            name: "PetRegistry",
            gas: GAS.registry,
          },
          "confirm",
        );
        await waitFor(
          "the day saved on chain",
          async () =>
            (await decodedSince(registry, petRegistryAbi as Abi, from)).some(
              (t) => t.call === "checkpoint" && t.status === "success",
            ),
          300_000,
        );
        await page2.waitForTimeout(3_000);
        await shot(page2, "35-saved");
      });

      await test.step("before paying, the confirm says the page will not carry Bao's name; the name claimed on X Layer", async () => {
        // the page carries the name X Layer holds (PetLook), and Bao's was never claimed there (P47-3)
        const row = page2.locator(".ks-row").last();
        const make = row.locator(".ks-day.is-ready .btn.primary");
        await make.scrollIntoViewIfNeeded();
        await make.click();
        await expect(page2.locator(".fam-modal .ks-unnamed")).toContainText(`Lingxi #${pet}`, { timeout: 60_000 });
        await shot(page2, "36a-confirm-name-not-on-chain");
        await page2.locator(".fam-modal .btn", { hasText: W("Not now", "先不了") }).click();
        // as the confirm says: "Name on chain" on this page
        const claim = page2.locator(".keeping", { hasText: W("Name on chain", "链上名字") });
        await claim.scrollIntoViewIfNeeded();
        await expect(claim.locator("#chain-name")).toHaveValue(BAO);
        await shot(page2, "36b-name-claim");
        await claim.getByRole("button", { name: W("Claim this name", "认领这个名字") }).click();
        await walletAsks(
          "36c-name",
          { to: look, abi: petLookAbi as Abi, fn: "setName", value: 0n, name: "PetLook", gas: GAS.registry },
          "confirm",
        );
        await expect(claim).toContainText(W(`Known on chain as ${BAO}`, `在链上叫做${BAO}`), { timeout: 300_000 });
        expect(await ps.pub.readContract({ address: look, abi: petLookAbi, functionName: "nameOf", args: [pet] })).toBe(
          BAO,
        );
        await shot(page2, "36d-name-claimed");
      });

      await test.step("the 满月 keepsake made at the price shown, checked in Rabby, read back from the chain", async () => {
        const row = page2.locator(".ks-row").last();
        const make = row.locator(".ks-day.is-ready .btn.primary");
        await make.scrollIntoViewIfNeeded();
        await shot(page2, "36-keepsake-ready");
        const held0 = await ps.pub.getBalance({ address: ps.keepsakes });
        const from = (await ps.pub.getBlockNumber()) + 1n;
        const done = await record(page2, "keepsake-make", BAO);
        await make.click();
        await expect(page2.locator(".fam-modal")).toContainText("0.05 OKB");
        await page2.waitForTimeout(1_500);
        await expect(page2.locator(".fam-modal .ks-unnamed"), "the name is on X Layer now").toHaveCount(0);
        await shot(page2, "37-keepsake-confirm");
        await page2.locator(".fam-modal .btn.primary").click();
        await walletAsks(
          "38-keepsake",
          {
            to: ps.keepsakes,
            abi: keepsakesAbi as Abi,
            fn: "make",
            value: KEEPSAKE_PRICE,
            name: "Keepsakes",
            gas: GAS.keepsake,
          },
          "confirm",
        );
        await page2.locator(".ks-page").waitFor({ timeout: 300_000 });
        await done();
        await page2.waitForTimeout(1_000);
        await shot(page2, "39-keepsake-page");
        expect(await ps.pub.getBalance({ address: ps.keepsakes }), "the contract holds exactly 0.05 OKB more").toBe(
          held0 + KEEPSAKE_PRICE,
        );
        const ks = await ps.pub.readContract({
          address: ps.keepsakes,
          abi: keepsakesAbi,
          functionName: "made",
          args: [pet, 30n],
        });
        expect(ks).toBeGreaterThan(0n);
        expect(
          (
            await ps.pub.readContract({ address: ps.keepsakes, abi: keepsakesAbi, functionName: "ownerOf", args: [ks] })
          ).toLowerCase(),
        ).toBe(ME.toLowerCase());
        const pageRec = await ps.pub.readContract({
          address: ps.keepsakes,
          abi: keepsakesAbi,
          functionName: "page",
          args: [ks],
        });
        evidence.chain.push({ keepsake: ks, page: pageRec });
        // the page as the chain draws it: SVG bytes from the contract itself
        const svg = hexToString(
          await ps.pub.readContract({
            address: ps.keepsakes,
            abi: keepsakesAbi,
            functionName: "pageSvgOf",
            args: [ks],
          }),
        );
        writeFileSync(join(dir, `keepsake-${ks}-chain.svg`), svg);
        expect(svg).toContain(BAO);
        const [tx] = await decodedSince(ps.keepsakes, keepsakesAbi as Abi, from);
        expect(tx).toMatchObject({ status: "success", call: "make", value: KEEPSAKE_PRICE });
        expect(tx!.from.toLowerCase()).toBe(ME.toLowerCase());
        const made = tx!.events.find((e) => e.event === "Made")?.args as {
          petId: bigint;
          day: number | bigint;
          paid: bigint;
        };
        expect(made.petId).toBe(pet);
        expect(Number(made.day)).toBe(30);
        expect(made.paid).toBe(KEEPSAKE_PRICE);
        evidence.notes.push(`keepsake #${ks} for pet ${pet}; make gas: limit ${tx!.gasLimit}, used ${tx!.gasUsed}`);
        // the page the game shows is the chain's own drawing
        const shown = decodeURIComponent(
          ((await page2.locator(".ks-page").getAttribute("src")) ?? "").replace(
            /^data:image\/svg\+xml;charset=utf-8,/,
            "",
          ),
        );
        expect(shown, "the game shows the page exactly as the chain draws it").toBe(svg);
        await page2.locator(".ks-page-card .btn.primary").click();
        await expect(row).toContainText(W(`See keepsake #${ks}`, `看纪念 #${ks}`));
        await shot(page2, "40-keepsake-row-made");
        // plan 47 B1 (T15): the keepsake's page opened from the row and closed again
        const seen = await record(page2, "keepsake-page-open-close", BAO);
        await row.locator(".ks-day.is-made .btn").first().click();
        await page2.locator("img.ks-page").waitFor({ timeout: 120_000 });
        await page2.waitForTimeout(1_500);
        await page2.locator(".ks-page-card .btn.primary").click();
        await page2.locator("img.ks-page").waitFor({ state: "detached", timeout: 30_000 });
        await seen();
      });

      await test.step("its frame on the Decorate shelf, stood at home", async () => {
        await page2.keyboard.press("Escape");
        await page2.locator(".room-act", { hasText: W("Decorate", "布置") }).click();
        const frame = page2.locator(".decor-piece", { hasText: W("Full-month portrait", "满月照") });
        await frame.waitFor({ timeout: 120_000 });
        await shot(page2, "41-frame-shelf");
        await frame.click();
        const box = await page2.locator(".stage").boundingBox();
        if (!box) throw new Error("the room is not on the screen");
        await page2.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.6);
        await page2.locator(".decor-bar .btn.primary").first().click();
        await page2.waitForTimeout(1_500);
        await shot(page2, "42-frame-placed");
        expect(await page2.evaluate(() => localStorage.getItem("lingxi.world.v1") ?? "")).toContain("frame-30");
      });

      await test.step("the keepsake row and its page as pictures in eight looks", async () => {
        for (const l of LOOKS) {
          await dress(page2, l);
          await sheet(page2, "me");
          const row = page2.locator(".ks-row").last();
          // the row is drawn again as the wallet's keepsakes are read (HB4-5): its newest copy is scrolled to
          await row.locator(".ks-day.is-made .btn").first().waitFor({ timeout: 120_000 });
          await expect(async () => row.scrollIntoViewIfNeeded({ timeout: 2_000 })).toPass({ timeout: 30_000 });
          await page2.waitForTimeout(600);
          await page2.screenshot({ path: picture(l, "04-keepsake-row") });
          await row.locator(".ks-day.is-made .btn").first().click();
          await page2.locator("img.ks-page").waitFor({ timeout: 120_000 });
          await page2.waitForFunction(
            () => (document.querySelector("img.ks-page") as HTMLImageElement | null)?.complete,
          );
          await page2.waitForTimeout(600);
          await page2.screenshot({ path: picture(l, "05-keepsake-page") });
          await page2.locator(".ks-page-card .btn.primary").click();
        }
      });
      save();
      expect.soft(evidence.errors, "no console or page errors in the game").toEqual([]);
    } finally {
      save();
      await ctx.close().catch(() => {});
    }
  });
});
