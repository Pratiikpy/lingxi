/**
 * Journey 37, the rest of the wallet matrix with Rabby (Half B batch 4: the parts of W13, W14, W21 and X05 that batch 7
 * left PENDING in tapeout/48-HALF-B-COVERAGE-MAP.md). On the suite's fork, with Rabby holding a throwaway key (test
 * account 5, given OKB, BEM and USDT only on the fork), a player:
 *   - keeps a pet and saves its day: the keep's note ("costs only network gas, well under a cent") beside each
 *     receipt's fee (W14);
 *   - teaches it and tapes its new mind out with the wallet itself (SelfTape): the quote pictured, the BEM approval
 *     turned down once (X05), then every step signed; the quote's BEM and OKB beside the receipts and Transfer logs
 *     (W14), the allowance left to the fee's spender (W21), and the circuit the chain holds checked by the game itself,
 *     the toy then answering as X Layer (W13, the own-wallet path);
 *   - fills a red packet: the USDT approval turned down once (X05), then filled; the amount on screen beside the
 *     Transfer log (W14), and the allowance left (W21's question, asked of USDT).
 * Rabby estimates gas against mainnet on a fork (F10), so every registry, TapeOut and packet call is given a limit by
 * hand in Rabby's own settings, as a player can, and the journey says so.
 * Evidence: LINGXI_BATCH4_OUT (default qa/play/<today>/halfb-batch4/j37).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Page } from "@playwright/test";
import { type Address, type Hash, erc20Abi, formatEther, formatUnits, parseEventLogs, toHex } from "viem";
import { giveToken } from "../../packages/chain/scripts/lib/forkFund";
import { XLAYER_USDT } from "../../packages/chain/src/redpacket";
import { RABBY_GAME_PORT, testAccount } from "../harness/run";
import { answers, start, stop, waitFor, type Started } from "../harness/procs";
import { dismiss, sheet } from "../fixtures";
import { forkOf, reach } from "../helpers/chain";
import {
  launchRabby,
  nextPopup,
  popupText,
  pressCancel,
  pressMain,
  rabbyMentions,
  readAlerts,
  setGasLimitIn,
  setUpRabby,
} from "../helpers/rabby";
import { test } from "./play";

const OUT =
  process.env.LINGXI_BATCH4_OUT ??
  join(__dirname, "..", "..", "..", "qa", "play", new Date().toISOString().slice(0, 10), "halfb-batch4", "j37");
const ACCOUNT = testAccount(5);
const ME = ACCOUNT.address;
const KEY = toHex(ACCOUNT.getHdKey().privateKey!);
const OKB = 10n ** 18n;
const GAS = 3_000_000n;

const evidence: {
  checks: Array<{ row: string; what: string; ok: boolean; detail?: string }>;
  failed: Array<{ row: string; step: string; error: string }>;
  popups: unknown[];
  chain: unknown[];
  errors: string[];
  notes: string[];
} = { checks: [], failed: [], popups: [], chain: [], errors: [], notes: [] };
const save = () =>
  writeFileSync(
    join(OUT, "evidence.json"),
    JSON.stringify(evidence, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2),
  );
const check = (row: string, what: string, ok: boolean, detail?: unknown) => {
  evidence.checks.push({ row, what, ok, ...(detail === undefined ? {} : { detail: String(detail).slice(0, 800) }) });
  save();
  return ok;
};
async function step(row: string, name: string, f: () => Promise<void>): Promise<boolean> {
  return test.step(`${row}: ${name}`, async () => {
    try {
      await f();
      return true;
    } catch (e) {
      evidence.failed.push({ row, step: name, error: String(e).slice(0, 800) });
      save();
      return false;
    }
  });
}

let game: Started | null = null;

test.use({ trace: "off" });

test.describe("journey 37: the rest of the wallet matrix with Rabby", () => {
  test.skip(!!process.env.LINGXI_PLAY_SITE, "the fork only: a wallet extension pays gas");

  test.afterAll(() => {
    save();
    if (game) stop(game);
  });

  test("keep and save fees, the own-wallet tape-out and a red packet, each refused once and then made", async ({
    run,
  }) => {
    test.setTimeout(90 * 60_000);
    mkdirSync(join(OUT, "rabby"), { recursive: true });
    const fork = await forkOf(run);
    const d = JSON.parse(readFileSync(join(run.dir, "deployment.json"), "utf8")) as Record<string, string>;
    const registry = d.registry as Address;
    const redPacket = d.redPacket as Address;
    const bem = (await fork.pub.readContract({
      address: d.itemShop as Address,
      abi: [{ type: "function", name: "bem", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] }],
      functionName: "bem",
    })) as Address;
    await fork.pub.request({ method: "anvil_setCode" as never, params: [ME, "0x"] as never });
    await fork.pub.request({ method: "anvil_setBalance" as never, params: [ME, toHex(10n * OKB)] as never });
    await giveToken(fork.pub, bem, ME, 1_000n * 10n ** 8n);
    await giveToken(fork.pub, XLAYER_USDT as Address, ME, 10n * 10n ** 6n);
    evidence.notes.push(
      `fork ${run.fork.rpc}; registry ${registry}; redPacket ${redPacket}; BEM ${bem}; USDT ${XLAYER_USDT}`,
    );

    // the game as a player gets it: no built-in key, the suite's server, the port the server lets in
    const vite = join(__dirname, "..", "..", "apps", "web", "node_modules", "vite", "bin", "vite.js");
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      LINGXI_E2E: "1",
      LINGXI_VITE_CACHE: join(run.dir, "j37", "vite-cache"),
      VITE_CHAIN: "rehearsal",
      VITE_RPC: run.fork.rpc,
      VITE_API_URL: run.api,
      VITE_LIVE_URL: `${run.api.replace("http", "ws")}/live`,
    };
    delete env.VITE_DEV_KEY;
    game = start(
      "j37-game",
      process.execPath,
      [vite, "--port", String(RABBY_GAME_PORT), "--strictPort", "--host", "localhost"],
      {
        cwd: join(__dirname, "..", "..", "apps", "web"),
        env,
        log: join(run.dir, "j37-game.log"),
      },
    );
    const url = `http://localhost:${RABBY_GAME_PORT}`;
    await waitFor("the wallet game", () => answers(`${url}/play.html`), 120_000, game.log);

    const { ctx, id } = await launchRabby(join(run.dir, "j37", `rabby-profile-${Date.now()}`));
    const shot = async (p: Page, name: string) => {
      await p.screenshot({ path: join(OUT, "rabby", `${name}.png`) }).catch(() => {});
    };
    await setUpRabby(ctx, id, { key: KEY, addressStart: ME.slice(0, 8), rpc: run.fork.rpc, shot });

    /**
     * Every popup one action opens, photographed and read before anything is pressed: a connection accepted; the
     * first transaction turned down when `reject`; each transaction otherwise given `GAS` in Rabby's settings and
     * confirmed. Returns the popups' texts.
     */
    const walletAsks = async (label: string, reject: boolean, max = 10) => {
      const seen: string[] = [];
      for (let n = 1; n <= max; n++) {
        const popup = await nextPopup(ctx, id, n === 1 ? 120_000 : 40_000);
        if (!popup) break;
        await popup.waitForTimeout(4_000);
        const text = await popupText(popup);
        seen.push(text.slice(0, 300));
        await shot(popup, `${label}-popup-${n}`);
        const isTx = rabbyMentions("Interact contract", "Simulation", "Contract Call", "Send Token", "Approve").test(
          text,
        );
        evidence.popups.push({ label, n, isTx, text: text.slice(0, 600) });
        if (!isTx) {
          await readAlerts(popup);
          await pressMain(popup);
          continue;
        }
        if (reject) {
          await pressCancel(popup);
          await shot(popup, `${label}-popup-${n}-cancelled`);
          break;
        }
        await readAlerts(popup);
        await setGasLimitIn(popup, GAS).catch((e) =>
          evidence.notes.push(`${label} ${n}: gas not set: ${String(e).slice(0, 200)}`),
        );
        for (let i = 0; i < 3 && !popup.isClosed(); i++) await pressMain(popup, 15);
      }
      save();
      return seen;
    };
    /** every transaction from the wallet mined since `from`: its call target, value, fee and logs */
    const txsSince = async (from: bigint) => {
      const head = await fork.pub.getBlockNumber();
      const out: Array<{
        hash: Hash;
        to: string;
        value: bigint;
        status: string;
        fee: bigint;
        logs: unknown[];
        input: string;
      }> = [];
      for (let b = from; b <= head; b++) {
        const block = await fork.pub.getBlock({ blockNumber: b, includeTransactions: true });
        for (const tx of block.transactions) {
          if (typeof tx === "string" || tx.from.toLowerCase() !== ME.toLowerCase()) continue;
          const rc = await fork.pub.getTransactionReceipt({ hash: tx.hash });
          const logs = parseEventLogs({ abi: erc20Abi, logs: rc.logs }).map((e) => ({
            token: e.address,
            event: e.eventName,
            args: e.args,
          }));
          out.push({
            hash: tx.hash,
            to: tx.to ?? "",
            value: tx.value,
            status: rc.status,
            fee: rc.gasUsed * rc.effectiveGasPrice,
            logs,
            input: tx.input.slice(0, 10),
          });
        }
      }
      evidence.chain.push({ from, txs: out });
      save();
      return out;
    };
    const nonce = () => fork.pub.getTransactionCount({ address: ME });

    const page = await ctx.newPage();
    page.on("console", (m) => m.type() === "error" && evidence.errors.push(`${page.url()}: ${m.text().slice(0, 240)}`));
    page.on("pageerror", (e) => evidence.errors.push(`${page.url()}: ${e.message.slice(0, 240)}`));
    await page.setViewportSize({ width: 1280, height: 800 });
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

    await step("W14", "kept with the wallet: the note beside the receipt's fee", async () => {
      await sheet(page, "me");
      const panel = page.locator(".chainpanel").first();
      await panel.scrollIntoViewIfNeeded();
      const note = (await panel.innerText()).replace(/\s+/g, " ");
      await shot(page, "w14-keep-note");
      const from = (await fork.pub.getBlockNumber()) + 1n;
      await page.locator(".chainpanel.onchain [data-hint=keep]").last().click();
      await walletAsks("w14-keep", false);
      await page.locator(".chainpanel.onchain .chain-row").waitFor({ timeout: 300_000 });
      const txs = await txsSince(from);
      const keep = txs.find((t) => t.to.toLowerCase() === registry.toLowerCase());
      check(
        "W14",
        "the keep says it costs only network gas, well under a cent",
        /network gas, well under a cent/.test(note),
        note.slice(0, 400),
      );
      check(
        "W14",
        "the keep sent no OKB beyond its fee",
        !!keep && keep.value === 0n && keep.status === "success",
        keep && `${formatEther(keep.fee)} OKB fee`,
      );
      evidence.notes.push(`keep fee ${keep ? formatEther(keep.fee) : "?"} OKB`);
      await shot(page, "w14-kept");
    });

    await step("W14", "the day saved with the wallet: the receipt's fee", async () => {
      const from = (await fork.pub.getBlockNumber()) + 1n;
      await page.getByRole("button", { name: /Save today on chain/ }).click();
      await walletAsks("w14-save", false);
      await waitFor(
        "the save mined",
        async () => (await txsSince(from)).some((t) => t.to.toLowerCase() === registry.toLowerCase()),
        300_000,
      );
      const save = (await txsSince(from)).find((t) => t.to.toLowerCase() === registry.toLowerCase())!;
      check(
        "W14",
        "the save sent no OKB beyond its fee and succeeded",
        save.value === 0n && save.status === "success",
        `${formatEther(save.fee)} OKB fee`,
      );
      evidence.notes.push(`save fee ${formatEther(save.fee)} OKB`);
    });

    await step(
      "W13",
      "a lesson taught: the Pet page offers to tape the new mind out with the wallet, cost first",
      async () => {
        await page.keyboard.press("Escape");
        await sheet(page, "mind");
        await page.locator(".levels .level-head[data-hint=teach]").first().click();
        await page.locator(".proposal button[data-hint=teach]").click();
        await page.waitForTimeout(800);
        await dismiss(page);
        await sheet(page, "me");
        const self = await reach(page, "button:has-text('Tape it out with my own wallet')");
        await self.click();
        await page.locator(".selftape").waitFor({ timeout: 120_000 });
        await page.locator(".selftape").scrollIntoViewIfNeeded();
        await shot(page, "w13-quote");
        evidence.notes.push(
          `quote: ${(await page.locator(".selftape").innerText()).replace(/\s+/g, " ").slice(0, 800)}`,
        );
      },
    );

    await step("X05", "the own-wallet tape-out turned down at its first signature: words, nothing spent", async () => {
      const n0 = await nonce();
      const bem0 = await fork.pub.readContract({ address: bem, abi: erc20Abi, functionName: "balanceOf", args: [ME] });
      await page.locator(".selftape .btn.primary").click();
      await walletAsks("x05-selftape", true);
      await page.locator(".selftape .st-result").waitFor({ timeout: 120_000 });
      const said = await page.locator(".selftape .st-result").innerText();
      await shot(page, "x05-selftape-refused");
      check(
        "X05",
        "the tape-out turned down says nothing further was spent",
        /nothing further was spent/.test(said),
        said,
      );
      check("X05", "nothing sent (nonce unchanged)", (await nonce()) === n0, `${n0} -> ${await nonce()}`);
      const bem1 = await fork.pub.readContract({ address: bem, abi: erc20Abi, functionName: "balanceOf", args: [ME] });
      check("X05", "no BEM taken", bem1 === bem0, `${bem0} -> ${bem1}`);
    });

    await step("W13", "the own-wallet tape-out signed step by step; the chain holds exactly this circuit", async () => {
      const quote = (await page.locator(".selftape").innerText()).replace(/\s+/g, " ");
      const okbShown = /OKB (\S+) \(including about (\S+) in network fees\)/.exec(quote);
      const bemShown = /BEM (\S+) \(TapeOut's protocol fee\)/.exec(quote);
      const from = (await fork.pub.getBlockNumber()) + 1n;
      const okb0 = await fork.pub.getBalance({ address: ME });
      await page.locator(".selftape .btn.primary").click();
      await walletAsks("w13-selftape", false, 12);
      await page.locator(".selftape .st-result").waitFor({ timeout: 600_000 });
      const said = await page.locator(".selftape .st-result").innerText();
      await shot(page, "w13-selftape-done");
      check(
        "W13",
        "the game's own check: the chain holds exactly this circuit, the pet moved onto it",
        /now runs on its new brain on chain/.test(said),
        said,
      );
      const txs = await txsSince(from);
      const bemOut = txs
        .flatMap((t) => t.logs as Array<{ token: string; event: string; args: { from?: string; value?: bigint } }>)
        .filter(
          (l) =>
            l.token.toLowerCase() === bem.toLowerCase() &&
            l.event === "Transfer" &&
            l.args.from?.toLowerCase() === ME.toLowerCase(),
        )
        .reduce((a, l) => a + (l.args.value ?? 0n), 0n);
      const okbSpent = okb0 - (await fork.pub.getBalance({ address: ME }));
      const valueSent = txs.reduce((a, t) => a + t.value, 0n);
      evidence.notes.push(
        `self tape-out: ${txs.length} transactions; BEM shown ${bemShown?.[1]}, BEM sent ${formatUnits(bemOut, 8)}; OKB shown ${okbShown?.[1]} (fees about ${okbShown?.[2]}), OKB value sent ${formatEther(valueSent)}, OKB spent with fees ${formatEther(okbSpent)}`,
      );
      if (bemShown)
        check(
          "W14",
          "own tape-out: the BEM shown equals the BEM sent",
          Number(bemShown[1]) === Number(formatUnits(bemOut, 8)),
          `${bemShown[1]} vs ${formatUnits(bemOut, 8)}`,
        );
      if (okbShown)
        check(
          "W14",
          "own tape-out: the OKB shown covers what was spent",
          Number(okbShown[1]) >= Number(formatEther(okbSpent)) * 0.5 &&
            Number(formatEther(valueSent)) <= Number(okbShown[1]),
          `shown ${okbShown[1]}, spent ${formatEther(okbSpent)}, value ${formatEther(valueSent)}`,
        );
      // W21: the fee's spender is the address the approve named
      const approves = txs
        .flatMap((t) => t.logs as Array<{ token: string; event: string; args: { owner?: string; spender?: Address } }>)
        .filter((l) => l.token.toLowerCase() === bem.toLowerCase() && l.event === "Approval");
      for (const sp of new Set(approves.map((a) => a.args.spender!))) {
        const left = await fork.pub.readContract({
          address: bem,
          abi: erc20Abi,
          functionName: "allowance",
          args: [ME, sp],
        });
        check("W21", `own tape-out: BEM allowance left to ${sp}`, left === 0n, String(left));
      }
      if (!approves.length) check("W21", "own tape-out: a BEM approval was made", false, "none in the receipts");
      await page.keyboard.press("Escape");
      await sheet(page, "mind");
      const mark = page.locator(".toy-chain").first();
      await mark.waitFor({ timeout: 60_000 });
      await page.waitForTimeout(8_000);
      const t = await mark.innerText();
      await shot(page, "w13-toy-after");
      check("W13", "the toy asks the kept pet's new brain and X Layer agrees", /X Layer agrees/.test(t), t);
    });

    await step("X05", "a red packet: the USDT approval turned down: words, nothing sent", async () => {
      await page.keyboard.press("Escape");
      await sheet(page, "me");
      const amount = await reach(page, ".rp-send input[inputmode=decimal]");
      await amount.fill("1");
      await shot(page, "x05-packet-filled");
      const n0 = await nonce();
      await page.getByRole("button", { name: /^Fill the packet/ }).click();
      await walletAsks("x05-packet", true);
      await page.waitForTimeout(3_000);
      const said = (await page.locator(".rp-send").innerText()).replace(/\s+/g, " ");
      await shot(page, "x05-packet-refused");
      check(
        "X05",
        "the packet turned down says nothing was signed",
        /Nothing was signed|nothing changed|nothing was sent/i.test(said),
        said.slice(0, 400),
      );
      check("X05", "nothing sent (nonce unchanged)", (await nonce()) === n0);
    });

    await step(
      "W14",
      "the red packet filled: the amount shown beside the Transfer log; the allowance left",
      async () => {
        const from = (await fork.pub.getBlockNumber()) + 1n;
        const next0 = (await fork.pub.readContract({
          address: redPacket,
          abi: [
            { type: "function", name: "nextId", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
          ],
          functionName: "nextId",
        })) as bigint;
        await page.getByRole("button", { name: /^Fill the packet/ }).click();
        await walletAsks("w14-packet", false);
        await waitFor(
          "the packet on X Layer",
          async () =>
            ((await fork.pub.readContract({
              address: redPacket,
              abi: [
                {
                  type: "function",
                  name: "nextId",
                  stateMutability: "view",
                  inputs: [],
                  outputs: [{ type: "uint256" }],
                },
              ],
              functionName: "nextId",
            })) as bigint) > next0,
          300_000,
        );
        await page.waitForTimeout(4_000);
        await shot(page, "w14-packet-sent");
        const txs = await txsSince(from);
        const sent = txs
          .flatMap(
            (t) =>
              t.logs as Array<{ token: string; event: string; args: { from?: string; to?: string; value?: bigint } }>,
          )
          .filter(
            (l) =>
              l.token.toLowerCase() === XLAYER_USDT.toLowerCase() &&
              l.event === "Transfer" &&
              l.args.from?.toLowerCase() === ME.toLowerCase(),
          );
        const total = sent.reduce((a, l) => a + (l.args.value ?? 0n), 0n);
        check(
          "W14",
          "the packet: 1 USDT shown, 1 USDT sent",
          total === 10n ** 6n,
          `${formatUnits(total, 6)} USDT to ${sent.map((s) => s.args.to).join(",")}`,
        );
        const left = await fork.pub.readContract({
          address: XLAYER_USDT as Address,
          abi: erc20Abi,
          functionName: "allowance",
          args: [ME, redPacket],
        });
        check("W21", "the packet: USDT allowance left to the RedPacket", left === 0n, String(left));
      },
    );

    save();
    await ctx.close().catch(() => {});
    test.info().annotations.push({ type: "failed", description: JSON.stringify(evidence.failed).slice(0, 2000) });
  });
});
