/**
 * Journey 38, the wallet matrix's last rows with Rabby beside other players (Half B batch 5: the outfit market,
 * breeding and adoption parts of W14, W16, W21 and X05 in tapeout/48-HALF-B-COVERAGE-MAP.md). On the suite's fork, one
 * isolated browser per party:
 *   - Rabby, holding a throwaway key (test account 5, given OKB and BEM only on the fork), in its own Chrome profile;
 *   - a creator (test wallet 0, the game's built-in key) who publishes one piece priced in OKB and one in BEM;
 *   - a friend (test wallet 1) whose grown pet makes a family with Rabby's pet, consenting on chain;
 *   - a breeder pair (test wallets 0 and 2, each its own browser) whose little one is offered at the adoption centre.
 * Rabby's player buys both pieces (W14: the price on the card beside the transaction's value or the BEM Transfer log;
 * W21: the BEM allowance left), welcomes the little one born on chain (W16: too little BEM said before any signature;
 * X05: the first transaction turned down; W14: the fee shown beside the BEM taken; W21), and adopts the breeder pair's
 * little one the same way. Rabby estimates gas against mainnet on a fork (F10), so every transaction is given a limit
 * by hand in Rabby's own settings, as a player can. Every check is written down and the journey goes on.
 * Evidence: LINGXI_BATCH5_OUT (default qa/play/<today>/halfb-batch5/j38).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Page } from "@playwright/test";
import { type Address, type Hash, erc20Abi, formatEther, formatUnits, parseEventLogs, toHex } from "viem";
import { giveToken as giveTokenOnce } from "../../packages/chain/scripts/lib/forkFund";
import { RABBY_GAME_PORT, testAccount } from "../harness/run";
import { answers, start, stop, waitFor, type Started } from "../harness/procs";
import { type Opened, dismiss, expect, hatch, sheet } from "../fixtures";
import { stored } from "../helpers/browser";
import { forkOf, reach, statusNote } from "../helpers/chain";
import { childOf, familyOnChain, grownAndBonded, hatchEgg } from "../helpers/family";
import { spotFor, tapVisitor } from "../helpers/room";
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
  process.env.LINGXI_BATCH5_OUT ??
  join(__dirname, "..", "..", "..", "qa", "play", new Date().toISOString().slice(0, 10), "halfb-batch5", "j38");
const ACCOUNT = testAccount(5);
const ME = ACCOUNT.address;
const KEY = toHex(ACCOUNT.getHdKey().privateKey!);
const OKB = 10n ** 18n;
const BEM = 10n ** 8n;
const GAS = 3_000_000n;
const DAY_S = 86_400;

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

/**
 * A write to the fork's state (a code, an OKB balance, a token balance) asked again when the fork is slow to answer (HB6-3,
 * harness): on the busy PC one `anvil_setStorageAt` took over the client's 60 s in batch 5's run 2 (the adoption was
 * then tried with half a BEM and the run lost its last three steps), and `anvil_setCode` did in batch 6's run 1, before
 * anything ran. Each of these writes is the same when made twice.
 */
async function patiently<T>(what: string, ask: () => Promise<T>): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await ask();
    } catch (e) {
      if (i >= 3 || !/TimeoutError|timed out|took too long/i.test(String(e))) throw e;
      evidence.notes.push(`the fork was slow to ${what} (try ${i}): asked again`);
    }
  }
}
const giveToken = (...args: Parameters<typeof giveTokenOnce>): Promise<bigint> =>
  patiently("set a balance", () => giveTokenOnce(...args));

/** Draws a small piece on the studio's grid and names it (as revenue.spec does). */
async function draw(p: Opened, name: string) {
  const studio = await reach(p.page, ".studio");
  for (const cell of ["2,1", "1,2", "2,2", "3,2", "2,3"])
    await studio.locator(`.studio-cell[aria-label='${cell}']`).dispatchEvent("pointerdown");
  await studio.locator(".studio-row input").fill(name);
}
/** Publishes the piece on screen in `coin` at `price` a copy, with the studio's own buttons. */
async function publish(p: Opened, coin: "BEM" | "OKB", price: string) {
  const studio = p.page.locator(".studio");
  const terms = studio.locator(".studio-publish");
  if (!(await terms.evaluate((d) => (d as HTMLDetailsElement).open))) await terms.locator("summary").click();
  await terms.locator(".studio-coin [role=radio]", { hasText: coin }).click();
  await terms.locator(".studio-terms input").first().fill(price);
  await terms.locator(".studio-terms input").nth(1).fill("10");
  await terms.locator("button.btn.primary").click();
  await statusNote(p.page, ".studio", /Published as market piece #\d+/, 180_000);
}

let game: Started | null = null;

test.use({ trace: "off" });

test.describe("journey 38: the market, a family and an adoption with Rabby beside other players", () => {
  test.skip(!!process.env.LINGXI_PLAY_SITE, "the fork only: a wallet extension pays gas");

  test.afterAll(() => {
    save();
    if (game) stop(game);
  });

  test("Rabby buys both pieces, welcomes a little one born on chain and adopts another, each refused first", async ({
    run,
    player,
  }) => {
    test.setTimeout(150 * 60_000);
    mkdirSync(join(OUT, "rabby"), { recursive: true });
    const fork = await forkOf(run);
    const d = JSON.parse(readFileSync(join(run.dir, "deployment.json"), "utf8")) as Record<string, string>;
    const bem = fork.bem;
    await patiently("clear the account's code", () =>
      fork.pub.request({ method: "anvil_setCode" as never, params: [ME, "0x"] as never }),
    );
    await patiently("set the account's OKB", () =>
      fork.pub.request({ method: "anvil_setBalance" as never, params: [ME, toHex(10n * OKB)] as never }),
    );
    await giveToken(fork.pub, bem, ME, 1_000n * BEM);
    evidence.notes.push(
      `fork ${run.fork.rpc}; Rabby ${ME}; BEM ${bem}; breeder ${d.breeder}; centre ${d.adoptionCentre}; markets ${d.outfitMarket} ${d.outfitMarketV2}`,
    );

    // the game as a player gets it: no built-in key, the suite's server, the port the server lets in
    const vite = join(__dirname, "..", "..", "apps", "web", "node_modules", "vite", "bin", "vite.js");
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      LINGXI_E2E: "1",
      LINGXI_VITE_CACHE: join(run.dir, "j38", "vite-cache"),
      VITE_CHAIN: "rehearsal",
      VITE_RPC: run.fork.rpc,
      VITE_API_URL: run.api,
      VITE_LIVE_URL: `${run.api.replace("http", "ws")}/live`,
    };
    delete env.VITE_DEV_KEY;
    game = start(
      "j38-game",
      process.execPath,
      [vite, "--port", String(RABBY_GAME_PORT), "--strictPort", "--host", "localhost"],
      { cwd: join(__dirname, "..", "..", "apps", "web"), env, log: join(run.dir, "j38-game.log") },
    );
    const url = `http://localhost:${RABBY_GAME_PORT}`;
    await waitFor("the wallet game", () => answers(`${url}/play.html`), 120_000, game.log);

    const { ctx, id } = await launchRabby(join(run.dir, "j38", `rabby-profile-${Date.now()}`));
    const shot = async (p: Page, name: string) => {
      await p.screenshot({ path: join(OUT, "rabby", `${name}.png`) }).catch(() => {});
    };
    await setUpRabby(ctx, id, { key: KEY, addressStart: ME.slice(0, 8), rpc: run.fork.rpc, shot });

    /**
     * Every popup one action opens, photographed and read before anything is pressed: connections and signatures
     * accepted; the first transaction turned down when `reject`; each transaction otherwise given `GAS` and confirmed.
     */
    const walletAsks = async (label: string, reject: boolean, max = 10, first = 120_000) => {
      const seen: string[] = [];
      for (let n = 1; n <= max; n++) {
        const popup = await nextPopup(ctx, id, n === 1 ? first : 40_000);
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
    type Log = {
      token: string;
      event: string;
      args: { from?: string; to?: string; owner?: string; spender?: Address; value?: bigint };
    };
    /** every transaction from the wallet mined since `from`: its target, value, fee and token logs */
    const txsSince = async (from: bigint, label: string) => {
      const head = await fork.pub.getBlockNumber();
      const out: Array<{
        hash: Hash;
        to: string;
        value: bigint;
        status: string;
        fee: bigint;
        logs: Log[];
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
            args: e.args as Log["args"],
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
      evidence.chain.push({ label, from, txs: out });
      save();
      return out;
    };
    const bemSent = (txs: Awaited<ReturnType<typeof txsSince>>) =>
      txs
        .flatMap((t) => t.logs)
        .filter(
          (l) =>
            l.token.toLowerCase() === bem.toLowerCase() &&
            l.event === "Transfer" &&
            l.args.from?.toLowerCase() === ME.toLowerCase(),
        )
        .reduce((a, l) => a + (l.args.value ?? 0n), 0n);
    /** W21: the BEM allowance left to every spender an approval in `txs` named, and to `spender` too */
    const allowancesLeft = async (txs: Awaited<ReturnType<typeof txsSince>>, label: string, spender?: string) => {
      const named = txs
        .flatMap((t) => t.logs)
        .filter((l) => l.token.toLowerCase() === bem.toLowerCase() && l.event === "Approval")
        .map((l) => l.args.spender!);
      const all = new Set([...named, ...(spender ? [spender as Address] : [])].map((a) => a.toLowerCase()));
      for (const sp of all) {
        const left = await fork.pub.readContract({
          address: bem,
          abi: erc20Abi,
          functionName: "allowance",
          args: [ME, sp as Address],
        });
        check("W21", `${label}: BEM allowance left to ${sp}`, left === 0n, String(left));
      }
      if (!named.length) evidence.notes.push(`${label}: no BEM approval in the receipts`);
    };
    const nonce = () => fork.pub.getTransactionCount({ address: ME });
    const bemOfMe = () => fork.bemOf(ME);
    const allowanceTo = (sp: string) =>
      fork.pub.readContract({ address: bem, abi: erc20Abi, functionName: "allowance", args: [ME, sp as Address] });
    /** no wallet popup in `ms`: nothing was asked to be signed */
    const noPopup = async (ms: number) => (await nextPopup(ctx, id, ms)) === null;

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
    // the first egg (the gentle line, as the friend's game is told below)
    await page.locator(".eggs .egg").nth(0).click();
    await page.fill("#pet-name", "Kiri");
    await page.click(".hatch-go");
    await page.locator(".stage").waitFor({ timeout: 60_000 });
    await page.waitForTimeout(1_200);
    await dismiss(page);

    // ---- the outfit market: a creator's two pieces, bought with Rabby -----------------------------------------------
    const creator = await player({ lang: "en", scheme: "light", size: "phone", wallet: 0 });
    await step("W14", "a creator publishes one piece in OKB and one in BEM", async () => {
      await hatch(creator, "Mochi");
      await sheet(creator.page, "me");
      await draw(creator, "Ember crown");
      await publish(creator, "OKB", "0.002");
      await draw(creator, "Ember staff");
      await publish(creator, "BEM", "0.5");
      await creator.page.keyboard.press("Escape");
    });
    for (const [name, coin] of [
      ["Ember crown", "OKB"],
      ["Ember staff", "BEM"],
    ] as const)
      await step(
        "W14",
        `the market: ${name} (${coin}) bought with Rabby, the price shown against the chain`,
        async () => {
          await page.keyboard.press("Escape");
          await sheet(page, "me");
          const market = await reach(page, ".fashion");
          if (!(await page.locator(".fashion-card").count())) await market.locator(".row .btn").first().click();
          const card = page.locator(".fashion-card", { hasText: name });
          await card.waitFor({ timeout: 120_000 });
          await card.scrollIntoViewIfNeeded();
          const text = (await card.innerText()).replace(/\s+/g, " ");
          const shown = new RegExp(`([0-9.]+) ${coin}`).exec(text)?.[1];
          await shot(page, `w14-market-${coin}-card`);
          const from = (await fork.pub.getBlockNumber()) + 1n;
          await card.locator(".fashion-actions .btn.primary").first().click();
          await walletAsks(`w14-market-${coin}`, false);
          await card.locator(".fashion-have").waitFor({ timeout: 240_000 });
          await shot(page, `w14-market-${coin}-bought`);
          const txs = await txsSince(from, `market ${coin}`);
          if (coin === "OKB") {
            const value = txs.reduce((a, t) => a + t.value, 0n);
            check(
              "W14",
              "the market (OKB): the price on the card equals the OKB sent",
              !!shown && Number(shown) === Number(formatEther(value)),
              `card ${shown} OKB; sent ${formatEther(value)} OKB in ${txs.length} transaction(s)`,
            );
          } else {
            const sent = bemSent(txs);
            check(
              "W14",
              "the market (BEM): the price on the card equals the BEM taken",
              !!shown && Number(shown) === Number(formatUnits(sent, 8)),
              `card ${shown} BEM; Transfer logs from the wallet ${formatUnits(sent, 8)} BEM`,
            );
            await allowancesLeft(txs, "the market (BEM)");
          }
        },
      );

    // ---- a family with Rabby's pet: the friend's grown pet, the friend's consent, Rabby welcomes the little one -----
    const friend = await player({ lang: "zh", scheme: "dark", size: "desktop", wallet: 1 });
    let fee: bigint | null = null;
    let petA = "";
    let petB = "";
    const born = page.locator(".fam-modal", { hasText: "A little one is born!" });
    const warn = born.locator(".warn");
    await step("W16", "Kiri and the friend's Tofu grow, are kept on chain, and the friend says yes", async () => {
      await page.keyboard.press("Escape");
      await hatchEgg(friend.page, friend.web, 1, "Tofu");
      const idA = (await stored(page, "lingxi.player.v1"))!;
      const idB = (await stored(friend.page, "lingxi.player.v1"))!;
      await grownAndBonded(page, 9, { id: idB, name: "Tofu", line: "bold" });
      await grownAndBonded(friend.page, 9, { id: idA, name: "Kiri", line: "gentle" });
      // Rabby keeps Kiri
      await sheet(page, "me");
      await (await reach(page, "[data-hint=keep]")).click();
      await walletAsks("keep-kiri", false);
      await page.waitForFunction(
        () =>
          Object.values(
            JSON.parse(localStorage.getItem("lingxi.chain.v2") ?? "{}") as Record<string, { petId?: string } | null>,
          ).some((r) => r?.petId),
        undefined,
        { timeout: 300_000 },
      );
      petA = Object.values(
        JSON.parse((await stored(page, "lingxi.chain.v2"))!) as Record<string, { petId: string }>,
      )[0]!.petId;
      await page.keyboard.press("Escape");
      // the friend keeps Tofu with the game's own key
      await sheet(friend.page, "me");
      await (await reach(friend.page, "[data-hint=keep]")).click();
      await friend.page.waitForFunction(
        () =>
          Object.values(
            JSON.parse(localStorage.getItem("lingxi.chain.v2") ?? "{}") as Record<string, { petId?: string } | null>,
          ).some((r) => r?.petId),
        undefined,
        { timeout: 240_000 },
      );
      petB = Object.values(
        JSON.parse((await stored(friend.page, "lingxi.chain.v2"))!) as Record<string, { petId: string }>,
      )[0]!.petId;
      await friend.page.keyboard.press("Escape");
      evidence.notes.push(`Kiri #${petA} (Rabby), Tofu #${petB} (wallet 1)`);
      // Tofu visits Kiri's home; Kiri's player asks for a family from the visitor's card
      await friend.page.goto(`${friend.web}/play.html?visit=${idA}`);
      await friend.page.locator(".stage").waitFor();
      await dismiss(friend.page);
      const card = page.locator(".visitor-card");
      for (let tries = 0; tries < 20 && !(await card.isVisible()); tries++) {
        await tapVisitor(page, spotFor(idB), { own: "adult", nth: tries });
        await page.waitForTimeout(400);
      }
      await card.getByRole("button", { name: "Family" }).click();
      const ask = friend.page.locator(".fam-modal");
      await ask.waitFor({ timeout: 30_000 });
      const yes = ask.getByRole("button", { name: "好呀" });
      await yes.waitFor({ timeout: 60_000 });
      await waitFor("the proposal checked on X Layer", () => yes.isEnabled(), 60_000);
      await yes.click();
      await ask.waitFor({ state: "detached", timeout: 120_000 });
      // the pets have lived on X Layer for longer than the Breeder's 7 days
      await fork.pub.request({ method: "evm_increaseTime" as never, params: [8 * DAY_S] as never });
      await fork.pub.request({ method: "evm_mine" as never, params: [] as never });
      await born.waitFor({ timeout: 120_000 });
      await born.locator(".fam-name input").fill("Bean");
      const said = (await born.innerText()).replace(/\s+/g, " ");
      const m = /costs ([0-9.]+) BEM, which is burned/.exec(said);
      fee = m ? BigInt(Math.round(Number(m[1]) * 1e8)) : null;
      evidence.notes.push(`newborn dialog: ${said.slice(0, 900)}`);
      await shot(page, "w14-breed-fee-said");
      check("W14", "breeding: the newborn dialog says the fee in BEM before Welcome", fee !== null, said.slice(0, 400));
    });

    await step("W16", "breeding with too little BEM: said before any signature, nothing sent", async () => {
      await giveToken(fork.pub, bem, ME, 0n);
      const n0 = await nonce();
      await born.getByRole("button", { name: "Welcome home" }).click();
      await warn.waitFor({ timeout: 120_000 });
      const said = (await warn.innerText()).replace(/\s+/g, " ");
      await shot(page, "w16-breed-low-bem");
      check(
        "W16",
        "breeding: too little BEM is said",
        /doesn't hold the [0-9.]+ BEM for being born on chain/.test(said),
        said,
      );
      check("W16", "breeding: no wallet popup", await noPopup(10_000));
      check("W16", "breeding: nothing sent (nonce unchanged)", (await nonce()) === n0, `${n0} -> ${await nonce()}`);
      check(
        "W16",
        "breeding: no approval given",
        (await allowanceTo(d.breeder!)) === 0n,
        String(await allowanceTo(d.breeder!)),
      );
    });

    await step(
      "X05",
      "breeding: the first transaction turned down in Rabby: the game's words, nothing taken",
      async () => {
        await giveToken(fork.pub, bem, ME, 1_000n * BEM);
        const n0 = await nonce();
        const b0 = await bemOfMe();
        await born.getByRole("button", { name: "Try again" }).click();
        // the refusal above goes while the birth is worked on; the next words are the answer to this press
        await warn.waitFor({ state: "detached", timeout: 30_000 }).catch(() => {});
        await walletAsks("x05-breed", true);
        await warn.waitFor({ timeout: 120_000 });
        await page.waitForTimeout(1_500);
        const said = (await warn.innerText()).replace(/\s+/g, " ");
        await shot(page, "x05-breed-refused");
        check(
          "X05",
          "breeding turned down says nothing was signed, in the game's words",
          /Nothing was signed/.test(said) && !/User rejected|User denied/.test(said),
          said,
        );
        check("X05", "breeding: nothing sent (nonce unchanged)", (await nonce()) === n0, `${n0} -> ${await nonce()}`);
        check("X05", "breeding: no BEM taken", (await bemOfMe()) === b0, `${b0} -> ${await bemOfMe()}`);
      },
    );

    await step("W14", "breeding signed: the fee shown equals the BEM taken; the allowance left", async () => {
      const from = (await fork.pub.getBlockNumber()) + 1n;
      await born.getByRole("button", { name: "Try again" }).click();
      await walletAsks("w14-breed", false, 12);
      for (let tries = 0; tries < 4; tries++) {
        const gone = await born
          .waitFor({ state: "detached", timeout: 240_000 })
          .then(() => true)
          .catch(() => false);
        if (gone) break;
        evidence.notes.push(
          `birth still on screen: ${(await born.innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 300)}`,
        );
        await page.waitForTimeout(60_000);
        await born.getByRole("button", { name: "Try again" }).click();
        await walletAsks(`w14-breed-again-${tries}`, false, 6, 30_000);
      }
      await shot(page, "w14-breed-done");
      const child = await childOf(page, [petA, petB]);
      check("W14", "breeding: the little one has its own record", !!child, child);
      const txs = await txsSince(from, "breeding");
      const sent = bemSent(txs);
      check(
        "W14",
        "breeding: the fee shown equals the BEM taken",
        fee !== null && sent === fee,
        `shown ${fee === null ? "?" : formatUnits(fee, 8)} BEM; taken ${formatUnits(sent, 8)} BEM`,
      );
      await allowancesLeft(txs, "breeding", d.breeder);
    });
    await page
      .locator(".fam-modal")
      .waitFor({ state: "detached", timeout: 30_000 })
      .catch(() => dismiss(page));

    // ---- adoption: a breeder pair's little one, adopted by Rabby's player ---------------------------------------------
    let offered = "";
    await step("W16", "a breeder pair (wallets 0 and 2) offers its little one at the adoption centre", async () => {
      const fam = await familyOnChain(
        player,
        run,
        {
          a: { lang: "en", scheme: "light", size: "phone" },
          b: { lang: "zh", scheme: "dark", size: "desktop", wallet: 2 },
        },
        { family: "Family", yes: "好呀" },
      );
      await fam.yes.click();
      await fam.ask.waitFor({ state: "detached", timeout: 120_000 });
      await fork.pub.request({ method: "evm_increaseTime" as never, params: [8 * DAY_S] as never });
      await fork.pub.request({ method: "evm_mine" as never, params: [] as never });
      const nb = fam.a.page.locator(".fam-modal", { hasText: "A little one is born!" });
      await nb.waitFor({ timeout: 120_000 });
      await nb.locator(".fam-name input").fill("Pip");
      await nb.getByRole("button", { name: "Welcome home" }).click();
      for (let tries = 0; tries < 4; tries++) {
        const gone = await nb
          .waitFor({ state: "detached", timeout: 240_000 })
          .then(() => true)
          .catch(() => false);
        if (gone) break;
        await fam.a.page.waitForTimeout(60_000);
        await nb.getByRole("button", { name: "Try again" }).click();
      }
      offered = await childOf(fam.a.page, [fam.petA, fam.petB]);
      await sheet(fam.a.page, "me");
      const form = await reach(fam.a.page, ".adoption-offer");
      await form.locator("input").fill("1");
      await form.locator("button[type=submit]").click();
      await fam.a.page
        .locator(".adoption [role=status]", { hasText: "is waiting at the adoption centre" })
        .waitFor({ timeout: 300_000 });
      evidence.notes.push(`offered at the centre: Pip #${offered}, 1 BEM`);
    });

    const adoptCard = page.locator(".adoption-card", { hasText: "Pip" });
    const status = page.locator(".adoption [role=status]");
    const openCentre = async () => {
      await page.keyboard.press("Escape");
      await sheet(page, "me");
      await reach(page, ".adoption");
      await adoptCard.waitFor({ timeout: 180_000 });
      await adoptCard.scrollIntoViewIfNeeded();
      await adoptCard.locator(":text('Papers match X Layer')").waitFor({ timeout: 120_000 });
    };
    const statusInView = () =>
      status.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight;
      });
    let price = "";
    await step("W16", "adoption with too little BEM: said before any signature, nothing sent", async () => {
      await giveToken(fork.pub, bem, ME, BEM / 2n);
      await openCentre();
      price = /([0-9.]+) BEM/.exec(await adoptCard.locator(".adoption-price-tag").innerText())?.[1] ?? "";
      await shot(page, "w16-adopt-card");
      const n0 = await nonce();
      await adoptCard.getByRole("button", { name: "Adopt" }).click();
      await waitFor(
        "the adoption's answer",
        async () => (await status.innerText().catch(() => "")).trim() !== "",
        120_000,
      );
      const said = (await status.innerText()).replace(/\s+/g, " ");
      await shot(page, "w16-adopt-low-bem");
      check("W16", "adoption: too little BEM is said", /doesn't hold enough BEM/.test(said), said);
      check("W16", "adoption: the answer is on the screen (HB6-6)", await statusInView());
      check("W16", "adoption: no wallet popup", await noPopup(10_000));
      check("W16", "adoption: nothing sent (nonce unchanged)", (await nonce()) === n0, `${n0} -> ${await nonce()}`);
      check(
        "W16",
        "adoption: no approval given",
        (await allowanceTo(d.adoptionCentre!)) === 0n,
        String(await allowanceTo(d.adoptionCentre!)),
      );
    });

    await step("X05", "adoption: the approval turned down in Rabby: the game's words, nothing taken", async () => {
      await giveToken(fork.pub, bem, ME, 1_000n * BEM);
      const n0 = await nonce();
      const b0 = await bemOfMe();
      await adoptCard.getByRole("button", { name: "Adopt" }).click();
      await walletAsks("x05-adopt", true);
      await waitFor(
        "the adoption's answer",
        async () =>
          !/doesn't hold enough/.test(await status.innerText().catch(() => "")) &&
          (await status.innerText().catch(() => "")).trim() !== "",
        120_000,
      );
      await page.waitForTimeout(1_500);
      const said = (await status.innerText()).replace(/\s+/g, " ");
      await shot(page, "x05-adopt-refused");
      check(
        "X05",
        "adoption turned down says nothing was bought, in the game's words",
        /wasn't signed, so nothing was bought/.test(said) && !/User rejected|User denied/.test(said),
        said,
      );
      check("X05", "adoption: the answer is on the screen (HB6-6)", await statusInView());
      check("X05", "adoption: nothing sent (nonce unchanged)", (await nonce()) === n0, `${n0} -> ${await nonce()}`);
      check("X05", "adoption: no BEM taken", (await bemOfMe()) === b0, `${b0} -> ${await bemOfMe()}`);
    });

    await step("W14", "adoption signed: the price shown equals the BEM taken; the allowance left", async () => {
      const from = (await fork.pub.getBlockNumber()) + 1n;
      await adoptCard.getByRole("button", { name: "Adopt" }).click();
      await walletAsks("w14-adopt", false);
      await page.locator(".adoption [role=status]", { hasText: "came home with you" }).waitFor({ timeout: 300_000 });
      await shot(page, "w14-adopt-done");
      const txs = await txsSince(from, "adoption");
      const sent = bemSent(txs);
      check(
        "W14",
        "adoption: the price on the card equals the BEM taken",
        !!price && Number(price) === Number(formatUnits(sent, 8)),
        `card ${price} BEM; taken ${formatUnits(sent, 8)} BEM`,
      );
      check(
        "W14",
        "adoption: the little one is Rabby's on chain",
        (await fork.ownerOf(offered)).toLowerCase() === ME.toLowerCase(),
        await fork.ownerOf(offered),
      );
      await allowancesLeft(txs, "adoption", d.adoptionCentre);
    });

    save();
    await ctx.close().catch(() => {});
    test.info().annotations.push({ type: "failed", description: JSON.stringify(evidence.failed).slice(0, 2000) });
    expect.soft(evidence.failed, "every step ran").toEqual([]);
    expect
      .soft(
        evidence.checks.filter((c) => !c.ok),
        "every check held",
      )
      .toEqual([]);
    expect.soft(evidence.errors, "no console or page errors").toEqual([]);
  });
});
