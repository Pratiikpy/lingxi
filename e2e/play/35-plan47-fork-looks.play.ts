/**
 * Journey 35, plan 47's screens on the fork that need no wallet extension (Half B batch 4: rows S04b, S30, S31, S32,
 * G11, W30, W33 and W35 of tapeout/48-HALF-B-COVERAGE-MAP.md). The founder eggs, the season pass and the keepsakes are
 * deployed on the suite's fork by their own scripts (helpers/passes.ts with `founders`), a server and two games are
 * started against them, each game signing with its own test key (wallet 0 for the raiser, wallet 1 for a friend), so
 * every purchase here is a real transaction on the fork with no popup in between: the popups themselves are journeys 32
 * to 34. Time is moved on the fork's clock (X Layer's `born`, the contracts' seasons) and the game is given the same
 * time by its own server's clock answer, never by editing a pet.
 *
 * As players would:
 *   - the raiser keeps Mei, buys this season's pass, decorates the courtyard to its eight spaces and tries a ninth;
 *     the courtyard pictured at day, evening and night in four looks (S31); the numbers page read against the chain
 *     (S04b);
 *   - a friend visits: the courtyard is offered once the raiser links the wallet, and the friend steps in (G11);
 *   - the clock moved to 14 December: the season sheet offers Lantern only, Blossom is out of season, the courtyard
 *     keeps Blossom for its holder; Lantern bought, the courtyard dressed in either (W30, S31);
 *   - a founder, Dawn, hatched from an egg on a second device of the same wallet;
 *   - 31, 101 and 366 days on: the 满月 and 百日 parties once each, the day saved, each keepsake made for both pets,
 *     every page the game shows equal to the chain's own `pageSvgOf` (W33, S32); the 满月 frame stood at home, seen by
 *     the visiting friend, and back after the raiser's reload (W35); the numbers page again (S04b).
 * Every check records its failure and the journey goes on, so one run gives every row its evidence.
 * Evidence: LINGXI_BATCH4_OUT (default qa/play/<today>/halfb-batch4/j35).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type BrowserContext, type Page } from "@playwright/test";
import { hexToString } from "viem";
import { keepsakesAbi } from "../../packages/chain/src/keepsakesAbi";
import { petRegistryAbi } from "../../packages/chain/src/registryAbi";
import { seasonPassAbi } from "../../packages/chain/src/seasonPassAbi";
import { testAccount } from "../harness/run";
import { stop, waitFor } from "../harness/procs";
import { expect, sheet } from "../fixtures";
import { type Passes, startPasses } from "../helpers/passes";
import { layoutProblems } from "../helpers/layout";
import { test } from "./play";

const OUT =
  process.env.LINGXI_BATCH4_OUT ??
  join(__dirname, "..", "..", "..", "qa", "play", new Date().toISOString().slice(0, 10), "halfb-batch4", "j35");
const PICS = join(OUT, "pictures");
const SEASONS = ["blossom", "lantern", "harvest", "frost"] as const;
const DAY_S = 86_400;

type Look = { size: "phone" | "desktop"; scheme: "light" | "dark"; lang: "en" | "zh" };
const LOOKS: Look[] = [
  { size: "phone", scheme: "light", lang: "en" },
  { size: "phone", scheme: "dark", lang: "zh" },
  { size: "desktop", scheme: "light", lang: "zh" },
  { size: "desktop", scheme: "dark", lang: "en" },
];
const lookName = (l: Look) => `${l.size}-${l.scheme}-${l.lang}`;
const SIZE = { phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 800 } } as const;

const evidence: {
  checks: Array<{ row: string; what: string; ok: boolean; detail?: string }>;
  failed: Array<{ row: string; step: string; error: string }>;
  chain: unknown[];
  errors: string[];
  notes: string[];
  layout: Array<{ shot: string; problems: unknown[] }>;
} = { checks: [], failed: [], chain: [], errors: [], notes: [], layout: [] };
const save = () =>
  writeFileSync(
    join(OUT, "evidence.json"),
    JSON.stringify(evidence, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2),
  );
/** a check written down, never thrown: the journey goes on to give every row its evidence */
const check = (row: string, what: string, ok: boolean, detail?: unknown) => {
  evidence.checks.push({ row, what, ok, ...(detail === undefined ? {} : { detail: String(detail).slice(0, 600) }) });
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
 * S32: every dialog over the room as it comes and goes (the party, the welcome back, any other .fam-modal), with the
 * PC's time, kept in sessionStorage so a reload keeps the record; read back with `modalLog`.
 */
const MODAL_LOG = `if (location.protocol.startsWith("http")) addEventListener("DOMContentLoaded", () => {
  const seen = new Map();
  const note = (s) => { try { const l = JSON.parse(sessionStorage.getItem("s32.modals") || "[]"); l.push(Date.now() + " " + s); sessionStorage.setItem("s32.modals", JSON.stringify(l.slice(-200))); } catch (e) {} };
  note("page " + location.pathname);
  const look = () => {
    const now = new Set();
    for (const el of document.querySelectorAll(".fam-modal")) {
      const k = el.classList.contains("party-modal") ? "party" : el.querySelector(".welcome-card") || /While you were away|你不在的时候/.test(el.getAttribute("aria-label") || "") ? "welcome" : "dialog:" + (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 40);
      now.add(k);
      if (!seen.has(k)) { seen.set(k, 1); note("+" + k); }
    }
    for (const k of [...seen.keys()]) if (!now.has(k)) { seen.delete(k); note("-" + k); }
  };
  new MutationObserver(look).observe(document.body, { childList: true, subtree: true });
  look();
});`;
/** the harness's own presses that close dialogs, on the PC's clock (S32) */
const presses: string[] = [];

/** The game's clock, given by its server's answer: the fork's latest block, so the game and the chain agree. */
const clock = { offset: 0, set: false };

let ps: Passes;
let snapshot: string | null = null;

test.use({ trace: "off" });

test.describe("journey 35: plan 47's screens on the fork, in looks, with the clock moved", () => {
  test.skip(!!process.env.LINGXI_PLAY_SITE, "the fork only");

  test.beforeAll(async ({ run }) => {
    test.setTimeout(40 * 60_000);
    mkdirSync(PICS, { recursive: true });
    ps = await startPasses(run, { founders: true, wallets: [0, 1] });
    snapshot = (await ps.pub.request({ method: "evm_snapshot" as never, params: [] as never })) as string;
  });

  test.afterAll(async () => {
    save();
    if (snapshot) await ps.pub.request({ method: "evm_revert" as never, params: [snapshot] as never }).catch(() => {});
    if (ps) {
      await ps.pub
        .request({ method: "evm_setTime" as never, params: [Math.floor(Date.now() / 1000)] as never })
        .catch(() => {});
      await ps.pub.request({ method: "evm_mine" as never, params: [] as never }).catch(() => {});
    }
    for (const p of [...(ps?.procs ?? [])].reverse()) stop(p);
  });

  test("the pass, the courtyard, a friend's visit, the season turning and the three keepsakes, pictured in looks", async ({
    browser,
    run,
  }) => {
    test.setTimeout(150 * 60_000);
    const owner = testAccount(0).address;
    const forkNow = async () => Number((await ps.pub.getBlock()).timestamp);
    /**
     * HB6-4 (harness): the game's clock only ever goes forward, as a real server's does. The fork's latest block stands
     * still between blocks, so taking its time again set the game back by the minutes since that block, and the
     * courtyard's hours (day, evening, night, then day again for the next look) set it back by half a day: each time the
     * game went back and came forward the pet lived those hours again, and Mei was drawn a teen, then a child, then a
     * baby on the same day 8 (batch 5 run 2, and "day 0" beside day 1 in batch 4).
     */
    const syncClock = async () => {
      const next = (await forkNow()) * 1000 - Date.now();
      clock.offset = clock.set ? Math.max(clock.offset, next) : next;
      clock.set = true;
      evidence.notes.push(`game clock set to the fork: ${new Date(Date.now() + clock.offset).toISOString()}`);
    };
    /** the fork's clock moved to `ts` (seconds), one block mined; the games follow on their next answer */
    const moveTo = async (ts: number) => {
      const now = await forkNow();
      if (ts > now) await ps.pub.request({ method: "evm_increaseTime" as never, params: [ts - now] as never });
      await ps.pub.request({ method: "evm_mine" as never, params: [] as never });
      await syncClock();
    };
    await syncClock();

    const contexts: BrowserContext[] = [];
    /** a player's browser in a look, its game's clock the fork's, its errors kept */
    const open = async (web: string, l: Look, url = "/play.html", stateFrom?: BrowserContext) => {
      const ctx = await browser.newContext({
        viewport: SIZE[l.size],
        colorScheme: l.scheme,
        locale: l.lang === "zh" ? "zh-CN" : "en-US",
        ...(stateFrom ? { storageState: await stateFrom.storageState() } : {}),
      });
      contexts.push(ctx);
      await ctx.addInitScript(
        `if (location.protocol.startsWith("http")) { localStorage.setItem('lingxi.reveal.v1','1'); if (!localStorage.getItem('lingxi.lang')) localStorage.setItem('lingxi.lang','${l.lang}'); }`,
      );
      await ctx.route("**/api/time", (r) => r.fulfill({ json: { now: Date.now() + clock.offset } }));
      // S32: when each dialog over the room appears and goes, on the PC's clock, so a party not seen can be placed
      // against the welcome card and the harness's own presses
      await ctx.addInitScript(MODAL_LOG);
      ctx.on("page", (p) => {
        p.on("console", (m) => m.type() === "error" && evidence.errors.push(`${p.url()}: ${m.text().slice(0, 240)}`));
        p.on("pageerror", (e) => evidence.errors.push(`${p.url()}: ${e.message.slice(0, 240)}`));
      });
      const page = await ctx.newPage();
      await page.goto(`${web}${url}`);
      return { ctx, page };
    };
    const away = async (page: Page) => {
      for (let i = 0; i < 6; i++) {
        if (await page.locator(".party-modal").count()) return;
        // S32 (harness): never a button of the party, which is a .fam-modal too; `.last()` is resolved at the click, and
        // a party drawn while the welcome card's button was being waited on took the press ("See its growing-up days")
        if (await page.locator(".fam-modal:not(.party-modal)").count()) {
          presses.push(`${Date.now()} away: a dialog closed`);
          await page
            .locator(".fam-modal:not(.party-modal) button")
            .last()
            .click()
            .catch(() => {});
        } else if (await page.locator(".welcome-card").count())
          await page
            .locator(".welcome-card .btn")
            .last()
            .click()
            .catch(() => {});
        else if (await page.getByRole("dialog", { name: /While you were away|你不在的时候/ }).count())
          await page
            .getByRole("button", { name: /Welcome back|我回来啦/ })
            .click()
            .catch(() => {});
        else return;
        await page.waitForTimeout(400);
      }
    };
    const toHome = async (page: Page) => {
      await page.reload();
      await page.locator(".stage").waitFor({ timeout: 120_000 });
      await page.waitForTimeout(1_500);
      await away(page);
    };
    const hatch = async (page: Page, name: string) => {
      await page.locator(".hatch").first().waitFor({ timeout: 120_000 });
      await page.locator("div[data-prerender]").waitFor({ state: "detached", timeout: 60_000 });
      await page.fill("#pet-name", name);
      await page.click(".hatch-go");
      await page.locator(".stage").waitFor({ timeout: 60_000 });
      await page.waitForTimeout(1_200);
      await away(page);
    };
    const shot = async (page: Page, name: string) => {
      await page.screenshot({ path: join(PICS, `${name}.png`) }).catch(() => {});
      evidence.layout.push({ shot: name, problems: await layoutProblems(page).catch(() => []) });
    };
    /** a page put in a look: size, scheme and language, reloaded to home */
    const dress = async (page: Page, l: Look) => {
      await page.setViewportSize(SIZE[l.size]);
      await page.emulateMedia({ colorScheme: l.scheme });
      await page.evaluate((lang) => localStorage.setItem("lingxi.lang", lang), l.lang);
      await toHome(page);
    };
    const yardButton = (page: Page) => page.locator(".room-act", { hasText: /Courtyard|小院/ });
    const backInside = (page: Page) => page.locator(".room-act", { hasText: /Back inside|回屋里/ });
    const yardCount = async (page: Page) =>
      Number(
        /(\d+)(?: of |\/)8/.exec(
          await page
            .locator(".decor-count")
            .first()
            .innerText()
            .catch(() => ""),
        )?.[1] ?? -1,
      );
    /** what the room's message (RoomPanels' world toast) says within two seconds of a tap (the refusal fades) */
    const noticeSaid = async (page: Page) => {
      for (let i = 0; i < 10; i++) {
        const t = (
          await page
            .locator(".world-toast")
            .first()
            .innerText()
            .catch(() => "")
        ).trim();
        if (t) return t.replace(/\s+/g, " ");
        await page.waitForTimeout(200);
      }
      return "";
    };
    /** taps the room at a fraction of its box */
    const tapRoom = async (page: Page, fx: number, fy: number) => {
      const box = await page.locator(".stage").boundingBox();
      if (!box) throw new Error("the room is not on the screen");
      await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
      await page.waitForTimeout(600);
    };
    /** holds a piece not yet put down anywhere (the shelf marks a placed one "✓"); false when none is left */
    const holdPiece = async (page: Page) => {
      if (await page.locator(".decor-bar.placing").count()) return true;
      const pieces = page.locator(".decor-list .decor-piece:not([disabled])").filter({ hasNotText: "✓" });
      if (!(await pieces.count())) return false;
      await pieces.first().click();
      await page.waitForTimeout(400);
      return (await page.locator(".decor-bar.placing").count()) > 0;
    };
    // spots spread over the courtyard's floor; a tap that lands on a piece already down picks it up (the game's way of
    // moving one), so every tap is read back and the piece in hand is put down at the next free spot (S31, harness:
    // fixed spots once landed on the seventh piece and the count never reached eight)
    const SPOTS = [0.62, 0.76, 0.9].flatMap((fy) => [0.1, 0.26, 0.42, 0.58, 0.74, 0.9].map((fx) => [fx, fy] as const));
    /**
     * In the courtyard with Decorate open: fills the courtyard's eight spaces, then tries a ninth piece at a free spot.
     * Returns the count after each tap and what the game said to the ninth.
     */
    const fillYard = async (page: Page, pic: string) => {
      const counts: string[] = [];
      let spot = 0;
      while ((await yardCount(page)) < 8 && spot < SPOTS.length) {
        if (!(await holdPiece(page))) {
          counts.push("no piece left to pick");
          break;
        }
        const [fx, fy] = SPOTS[spot++]!;
        await tapRoom(page, fx, fy);
        counts.push(
          (
            await page
              .locator(".decor-count")
              .first()
              .innerText()
              .catch(() => "")
          ).trim(),
        );
      }
      const said = (await yardCount(page)) === 8 ? await tryNinth(page, pic) : "";
      counts.push(
        (
          await page
            .locator(".decor-count")
            .first()
            .innerText()
            .catch(() => "")
        ).trim(),
      );
      return { counts, said, spot };
    };
    /**
     * With the courtyard full and Decorate open: a ninth piece held and put down at a free spot; returns what the game
     * said. A tap that lands on a piece already down picks it up (7 of 8): it is put back where it was and the next free
     * spot is tried (S31, harness: a fixed spot picked up the mushroom in batch 5's first run)
     */
    const tryNinth = async (page: Page, pic: string) => {
      for (const [fx, fy] of [...SPOTS].reverse()) {
        if (!(await holdPiece(page))) return "";
        await tapRoom(page, fx, fy);
        if ((await yardCount(page)) < 8) {
          await tapRoom(page, fx, fy);
          continue;
        }
        const said = await noticeSaid(page);
        await shot(page, pic);
        return said;
      }
      return "";
    };
    /** the game's clock put forward to the next `hour` o'clock, local time (the courtyard's day, evening and night) */
    const atHour = async (page: Page, hour: number) => {
      const tz = await page.evaluate(() => -new Date().getTimezoneOffset());
      const local = Date.now() + clock.offset + tz * 60_000;
      const midnight = local - (local % (DAY_S * 1000));
      let at = midnight + hour * 3_600_000;
      if (at <= local) at += DAY_S * 1000;
      clock.offset = at - tz * 60_000 - Date.now();
    };
    const petIdOf = async (page: Page) => {
      const rec = await page.evaluate(() => localStorage.getItem("lingxi.chain.v2"));
      const id = /"petId":"(\d+)"/.exec(rec ?? "")?.[1];
      if (!id) throw new Error("the pet has no record on X Layer");
      return BigInt(id);
    };
    const numbers = async (tag: string) => {
      const out: Record<string, string> = {};
      for (const l of [LOOKS[0]!, LOOKS[2]!]) {
        const { ctx, page } = await open(ps.web[0]!, l, "/numbers.html");
        const sec = page.locator("section", { hasText: /Season passes and keepsakes|季票和成长纪念/ }).first();
        await sec.waitFor({ timeout: 120_000 });
        await page.waitForTimeout(3_000);
        await sec.scrollIntoViewIfNeeded();
        out[lookName(l)] = (await sec.innerText()).replace(/\s+/g, " ");
        await shot(page, `s04b-${tag}-${lookName(l)}`);
        await ctx.close();
      }
      const editions = Number(
        await ps.pub.readContract({ address: ps.pass, abi: seasonPassAbi, functionName: "editions" }),
      );
      const sold: string[] = [];
      for (let i = 1; i <= editions; i++) {
        const e = (await ps.pub.readContract({
          address: ps.pass,
          abi: seasonPassAbi,
          functionName: "edition",
          args: [BigInt(i)],
        })) as unknown as { season: number; sold: number };
        sold.push(`${SEASONS[e.season]} ${e.sold}`);
      }
      const nextId = await ps.pub.readContract({ address: ps.keepsakes, abi: keepsakesAbi, functionName: "nextId" });
      const chain = {
        tag,
        sold,
        passBalance: await ps.pub.getBalance({ address: ps.pass }),
        keepsakesMade: nextId - 1n,
        keepsakesBalance: await ps.pub.getBalance({ address: ps.keepsakes }),
      };
      evidence.chain.push({ s04b: chain, page: out });
      return { chain, page: out };
    };

    // ---- the raiser: Mei kept, this season's pass ------------------------------------------------------------
    const main: Look = { size: "desktop", scheme: "light", lang: "en" };
    const o = await open(ps.web[0]!, main);
    const page = o.page;
    let mei = 0n;
    /** W14's keep and save rows: what each registry call from the wallet cost, against "well under a cent" */
    const feesSince = async (from: bigint, label: string) => {
      const { registry: reg } = JSON.parse(readFileSync(join(run.dir, "plan47", "deployment.json"), "utf8")) as {
        registry: string;
      };
      const head = await ps.pub.getBlockNumber();
      for (let b = from; b <= head; b++) {
        const block = await ps.pub.getBlock({ blockNumber: b, includeTransactions: true });
        for (const tx of block.transactions) {
          if (typeof tx === "string" || tx.to?.toLowerCase() !== reg.toLowerCase()) continue;
          const rc = await ps.pub.getTransactionReceipt({ hash: tx.hash });
          const fee = rc.gasUsed * rc.effectiveGasPrice;
          evidence.chain.push({
            w14: label,
            hash: tx.hash,
            from: tx.from,
            status: rc.status,
            gasUsed: rc.gasUsed,
            gasPrice: rc.effectiveGasPrice,
            feeWei: fee,
            feeOkb: Number(fee) / 1e18,
          });
        }
      }
      save();
    };
    await step("S31", "Mei hatched and kept on X Layer; this season's pass bought", async () => {
      await hatch(page, "Mei");
      await sheet(page, "me");
      const note = (
        await page
          .locator(".chainpanel")
          .first()
          .innerText()
          .catch(() => "")
      ).replace(/\s+/g, " ");
      evidence.notes.push(`W14 keep panel before keeping: ${note.slice(0, 600)}`);
      const keepFrom = (await ps.pub.getBlockNumber()) + 1n;
      await page.getByRole("button", { name: /Keep Mei on X Layer/ }).click();
      await page.getByRole("button", { name: /Save today on chain/ }).waitFor({ timeout: 300_000 });
      mei = await petIdOf(page);
      await feesSince(keepFrom, "keep (built-in key)");
      await page.keyboard.press("Escape");
      await page.locator(".season-open").click();
      const card = page.locator(".pass-card");
      await card.locator(".pass-buy .btn.primary").click();
      await card.locator(".pass-note.ok", { hasText: "is yours for good" }).waitFor({ timeout: 300_000 });
      const passes = (await ps.pub.readContract({
        address: ps.pass,
        abi: seasonPassAbi,
        functionName: "passesOf",
        args: [owner],
      })) as readonly boolean[];
      check("S31", "the wallet holds this season's pass", passes.some(Boolean), passes.join(","));
      await page.keyboard.press("Escape");
    });

    // ---- a founder on a second device of the same wallet, while the sale is open (it closes before 14 Dec) ----
    const d = await open(ps.web[0]!, main);
    let dawn = 0n;
    await step("W33", "Dawn hatched from a founder egg (wallet 0's second device)", async () => {
      // HB4-11: the game's clock here is the fork's latest block, which can stand minutes from the PC's; the gap is
      // written down, as a founder hatch once failed on it
      evidence.notes.push(
        `W33: the game's clock is ${Math.round(clock.offset / 1000)} s from the PC's at Dawn's hatch`,
      );
      const card = d.page.locator(".founder-card");
      await card.waitFor({ timeout: 120_000 });
      await card.locator(".founder-buy .btn.primary").click();
      await card.locator(".founder-note.ok").waitFor({ timeout: 300_000 });
      await d.page.locator(".founder-choice").click();
      await d.page.fill("#pet-name", "Dawn");
      await d.page.click(".hatch-go");
      await d.page.locator(".founder-confirm .btn.primary").click();
      await d.page.locator(".stage").waitFor({ timeout: 60_000 });
      await d.page.locator(".founder-task", { hasText: /founder #\d+/ }).waitFor({ timeout: 300_000 });
      dawn = await petIdOf(d.page);
      evidence.notes.push(`Mei ${mei}, Dawn ${dawn}`);
    });

    await step("S31", "the courtyard decorated to its eight spaces, and a ninth piece tried", async () => {
      // eight spaces need eight pieces: the player is given the coins a few weeks of play earn, and buys them from the
      // bar as a player does (the only edit to the save; nothing of the pet's)
      await page.evaluate(() => {
        const w = JSON.parse(localStorage.getItem("lingxi.world.v1")!) as { coins: number };
        w.coins = 3000;
        localStorage.setItem("lingxi.world.v1", JSON.stringify(w));
      });
      await toHome(page);
      await yardButton(page).click();
      await page.locator(".room-name", { hasText: "Courtyard" }).waitFor({ timeout: 60_000 });
      await page.locator(".room-act", { hasText: "Decorate" }).click();
      const filled = await fillYard(page, "s31-ninth-piece");
      evidence.notes.push(`courtyard counts: ${filled.counts.join(" -> ")}; words after the ninth: ${filled.said}`);
      check(
        "S31",
        "the courtyard reaches 8 of 8",
        filled.counts.some((c) => /8 of 8/.test(c)),
        filled.counts.join(" -> "),
      );
      check(
        "S31",
        "a ninth piece is refused in words",
        /eight spaces are full/.test(filled.said) && !filled.counts.some((c) => /9 of 8/.test(c)),
        filled.said,
      );
      await page.locator(".decor-bar .btn.primary").first().click();
      await page.waitForTimeout(1_500);
      await shot(page, "s31-courtyard-eight");
    });

    const yardPictures = async (season: string) => {
      for (const l of LOOKS) {
        await dress(page, l);
        for (const [when, hour] of [
          ["day", 10],
          ["evening", 18],
          ["night", 23],
        ] as const) {
          await atHour(page, hour);
          await toHome(page);
          if (await backInside(page).count()) await backInside(page).click();
          await yardButton(page).click();
          await page.locator(".room-name").waitFor({ timeout: 60_000 });
          // drawn in its first frame: nothing waits once the room is named
          await page.waitForTimeout(250);
          await shot(page, `s31-${season}-${when}-${lookName(l)}-250ms`);
          await page.waitForTimeout(1_500);
          await shot(page, `s31-${season}-${when}-${lookName(l)}`);
          await backInside(page).click();
        }
      }
      await syncClock();
      await dress(page, main);
    };
    await step("S31", "the Blossom courtyard at day, evening and night in four looks", () => yardPictures("blossom"));

    await step("S30", "the season sheet and the pass card in four looks", async () => {
      for (const l of LOOKS) {
        await dress(page, l);
        await page.locator(".season-open").click();
        const c = page.locator(".pass-card");
        await c.locator(".pass-held, .pass-buy").first().waitFor({ timeout: 120_000 });
        await page.waitForTimeout(800);
        await shot(page, `s30-season-sheet-${lookName(l)}`);
        await c
          .locator(".pass-fine")
          .evaluate((el) => el.scrollIntoView({ block: "end" }))
          .catch(() => {});
        await page.waitForTimeout(500);
        await shot(page, `s30-pass-card-end-${lookName(l)}`);
        await page.keyboard.press("Escape");
      }
      await dress(page, main);
    });

    await step("S04b", "the numbers page after one pass sold", async () => {
      const n = await numbers("one-pass");
      for (const [look, text] of Object.entries(n.page))
        check(
          "S04b",
          `${look}: passes sold reads 1 with Blossom 1`,
          /Season passes sold 1 |卖出的季票 1 /.test(text) && /Blossom 1|花开 1/.test(text),
          text,
        );
    });

    // ---- a friend visits --------------------------------------------------------------------------------------
    const friendLook: Look = { size: "phone", scheme: "dark", lang: "zh" };
    const f = await open(ps.web[1]!, friendLook);
    const home = await page.evaluate(() => localStorage.getItem("lingxi.player.v1"));
    await step("G11", "the raiser links the wallet; the friend is offered the courtyard and steps in", async () => {
      await hatch(f.page, "豆豆");
      await sheet(page, "me");
      await page.locator(".me-parts-jump").nth(1).click();
      const link = page.getByRole("button", { name: "Link a wallet" });
      for (let i = 0; i < 10 && !(await link.count()); i++) await page.mouse.wheel(0, 600);
      await link.click();
      await page.locator(".extras", { hasText: "Linked" }).waitFor({ timeout: 60_000 });
      await toHome(page);
      await f.page.goto(`${ps.web[1]}/play.html?visit=${home}`, { waitUntil: "domcontentloaded" });
      await f.page.locator(".stage").waitFor({ timeout: 120_000 });
      await waitFor("the courtyard to reach the friend", async () => (await yardButton(f.page).count()) > 0, 180_000);
      for (const l of LOOKS) {
        await f.page.setViewportSize(SIZE[l.size]);
        await f.page.emulateMedia({ colorScheme: l.scheme });
        await f.page.evaluate((lang) => localStorage.setItem("lingxi.lang", lang), l.lang);
        await f.page.reload();
        await f.page.locator(".stage").waitFor({ timeout: 120_000 });
        await waitFor("the courtyard offered", async () => (await yardButton(f.page).count()) > 0, 120_000);
        await yardButton(f.page).click();
        const name = await f.page.locator(".room-name").innerText({ timeout: 60_000 });
        check(
          "G11",
          `${lookName(l)}: the friend's courtyard is named as theirs`,
          /A friend's courtyard|朋友家的小院/.test(name),
          name,
        );
        await f.page.waitForTimeout(250);
        await shot(f.page, `g11-friend-courtyard-${lookName(l)}-250ms`);
        await f.page.waitForTimeout(1_500);
        await shot(f.page, `g11-friend-courtyard-${lookName(l)}`);
        await backInside(f.page).click();
      }
    });

    // ---- the season turns: 14 December --------------------------------------------------------------------------
    await step(
      "W30",
      "14 December: the sheet offers Lantern only; Blossom out of season; Blossom kept in the courtyard",
      async () => {
        // Lantern goes on sale on 14 Dec 2026 (28 days after 16 November); 01:00 UTC is past it in any reading
        await moveTo(Date.UTC(2026, 11, 14, 1) / 1000);
        const now = await ps.pub.readContract({ address: ps.pass, abi: seasonPassAbi, functionName: "seasonNow" });
        check("W30", "the chain's season is Lantern", SEASONS[Number(now)] === "lantern", SEASONS[Number(now)]);
        await toHome(page);
        await page.locator(".season-open").click();
        const c = page.locator(".pass-card");
        await c.locator(".pass-held, .pass-buy").first().waitFor({ timeout: 120_000 });
        await page.waitForTimeout(1_500);
        const text = (await page.locator(".sheet").last().innerText()).replace(/\s+/g, " ");
        evidence.notes.push(`W30 season sheet: ${text.slice(0, 1200)}`);
        check(
          "W30",
          "the sheet offers the Lantern pass",
          /Lantern/.test(text) && (await c.locator(".pass-buy").count()) > 0,
          text,
        );
        await shot(page, "w30-season-sheet-lantern");
        await page.keyboard.press("Escape");
        await yardButton(page).click();
        await page.locator(".room-name", { hasText: "Courtyard" }).waitFor({ timeout: 60_000 });
        check("W30", "the Blossom courtyard is still the holder's", true);
        await shot(page, "w30-courtyard-blossom-kept");
        await backInside(page).click();
        await page.locator(".season-open").click();
        await c.locator(".pass-buy .btn.primary").click();
        await c.locator(".pass-note.ok").waitFor({ timeout: 300_000 });
        const passes = (await ps.pub.readContract({
          address: ps.pass,
          abi: seasonPassAbi,
          functionName: "passesOf",
          args: [owner],
        })) as readonly boolean[];
        check("W30", "the wallet holds Blossom and Lantern", !!passes[0] && !!passes[1], passes.join(","));
        await page.keyboard.press("Escape");
        await toHome(page);
        await yardButton(page).click();
        const picker = page.locator(".room-act", { hasText: /Dress for|换成/ });
        await picker.first().waitFor({ timeout: 120_000 });
        check(
          "W30",
          "the courtyard picker offers the other season held",
          (await picker.count()) > 0,
          await picker.allInnerTexts(),
        );
        await shot(page, "w30-courtyard-picker");
        if ((await picker.allInnerTexts()).some((t) => /Lantern/.test(t)))
          await page.locator(".room-act", { hasText: "Dress for Lantern" }).click();
        await page.waitForTimeout(1_500);
        await shot(page, "w30-courtyard-lantern");
        await backInside(page).click();
      },
    );
    await step("S31", "the Lantern courtyard at day, evening and night in four looks", () => yardPictures("lantern"));

    await step("S31", "the eight spaces filled, a ninth piece refused and the picker, in four looks", async () => {
      for (const l of LOOKS) {
        await dress(page, l);
        if (await backInside(page).count()) await backInside(page).click();
        await yardButton(page).click();
        await page.locator(".room-name").waitFor({ timeout: 60_000 });
        await page.waitForTimeout(250);
        await shot(page, `s31-eight-${lookName(l)}-250ms`);
        await page.waitForTimeout(1_500);
        await shot(page, `s31-eight-${lookName(l)}`);
        const picker = page.locator(".room-act", { hasText: /Dress for|换成/ });
        check(
          "S31",
          `${lookName(l)}: the picker offers the other season held`,
          (await picker.count()) > 0,
          await picker.allInnerTexts(),
        );
        await page.locator(".room-act", { hasText: /^\s*(Decorate|布置)\s*$/ }).click();
        const count = await yardCount(page);
        check("S31", `${lookName(l)}: the courtyard reads 8 of 8`, count === 8, count);
        const said = await tryNinth(page, `s31-ninth-refused-${lookName(l)}`);
        check(
          "S31",
          `${lookName(l)}: a ninth piece is refused in the look's language`,
          (l.lang === "zh" ? /8 个位置放满了/ : /eight spaces are full/).test(said) && (await yardCount(page)) === 8,
          said,
        );
        await page
          .locator(".decor-bar.placing .btn", { hasText: /Change|换一件/ })
          .first()
          .click()
          .catch(() => {});
        await page.locator(".decor-bar .btn.primary").first().click();
        await page.waitForTimeout(600);
        await backInside(page).click();
      }
      await dress(page, main);
    });

    // ---- the keepsakes ---------------------------------------------------------------------------------------
    const { registry } = JSON.parse(readFileSync(join(run.dir, "plan47", "deployment.json"), "utf8")) as {
      registry: `0x${string}`;
    };
    const registryBorn = async (pet: bigint) =>
      Number(
        (
          (await ps.pub.readContract({ address: registry, abi: petRegistryAbi, functionName: "pet", args: [pet] })) as {
            born: number | bigint;
          }
        ).born,
      );
    /** a pet's day `n` keepsake: the party (once), the day saved, the keepsake made, its page against the chain's */
    const keepsake = async (p: Page, pet: bigint, name: string, n: 30 | 100 | 365) => {
      await toHome(p);
      const party = p.locator(".party-modal");
      if (n !== 365) {
        // the party waits for a room with nothing else open (milestones.ts): a welcome-back card that comes up after
        // toHome's own closing is closed here as a player would, never the party itself (S32, harness)
        const t0 = Date.now();
        while (Date.now() - t0 < 120_000 && !(await party.count())) {
          if (await p.locator(".fam-modal:not(.party-modal)").count()) {
            presses.push(`${Date.now()} keepsake ${name} ${n}: a dialog closed while waiting for the party`);
            await p
              .locator(".fam-modal:not(.party-modal) button")
              .last()
              .click()
              .catch(() => {});
          }
          await p.waitForTimeout(500);
        }
        const shown = await party.count();
        const log = (await p.evaluate(() => sessionStorage.getItem("s32.modals")).catch(() => null)) ?? "[]";
        evidence.notes.push(
          `S32 ${name} day ${n}: party ${shown ? "seen" : "not seen"} after ${Date.now() - t0} ms; dialogs ${log}; harness presses ${presses.slice(-8).join(" | ")}`,
        );
        check("S32", `${name} day ${n}: the party plays`, shown > 0);
        if (shown) {
          await shot(p, `s32-${name}-party-${n}`);
          await party.locator(".btn.primary").click();
        }
        await toHome(p);
        await p.waitForTimeout(3_000);
        check("S32", `${name} day ${n}: the party plays once (none after a reload)`, (await party.count()) === 0);
      } else if (await party.count()) await party.locator(".btn.primary").click();
      await away(p);
      await sheet(p, "me");
      const saveFrom = (await ps.pub.getBlockNumber()) + 1n;
      await p.getByRole("button", { name: /Save today on chain/ }).click();
      await waitFor(
        `${name}'s day saved`,
        async () => {
          await p.waitForTimeout(3_000);
          return (
            (await p
              .getByRole("button", { name: /Save today on chain/ })
              .isEnabled()
              .catch(() => false)) === true
          );
        },
        300_000,
      );
      await p.waitForTimeout(20_000);
      await feesSince(saveFrom, `save, ${name} day ${n}`);
      const row = p.locator(".ks-row").last();
      await row.scrollIntoViewIfNeeded();
      const ready = row.locator(".ks-day.is-ready .btn.primary");
      await ready.first().waitFor({ timeout: 120_000 });
      await shot(p, `s32-${name}-row-ready-${n}`);
      await ready.first().click();
      await p.locator(".fam-modal").waitFor({ timeout: 60_000 });
      await shot(p, `s32-${name}-confirm-${n}`);
      await p.locator(".fam-modal .btn.primary").click();
      await p.locator("img.ks-page").waitFor({ timeout: 300_000 });
      await p.waitForFunction(() => (document.querySelector("img.ks-page") as HTMLImageElement | null)?.complete);
      await p.waitForTimeout(800);
      await shot(p, `s32-${name}-page-${n}`);
      const id = await ps.pub.readContract({
        address: ps.keepsakes,
        abi: keepsakesAbi,
        functionName: "made",
        args: [pet, BigInt(n)],
      });
      check("W33", `${name} day ${n}: made on chain`, id > 0n, id);
      const svg = hexToString(
        await ps.pub.readContract({ address: ps.keepsakes, abi: keepsakesAbi, functionName: "pageSvgOf", args: [id] }),
      );
      writeFileSync(join(PICS, `w33-${name}-${n}-chain.svg`), svg);
      const shown = decodeURIComponent(
        ((await p.locator("img.ks-page").getAttribute("src")) ?? "").replace(
          /^data:image\/svg\+xml;charset=utf-8,/,
          "",
        ),
      );
      check(
        "W33",
        `${name} day ${n}: the page the game shows is the chain's pageSvgOf exactly`,
        shown === svg,
        `${shown.length} vs ${svg.length}`,
      );
      await p.locator(".ks-page-card .btn.primary").click();
      await p.keyboard.press("Escape");
      return id;
    };
    const atDay = async (n: number) => {
      const born = Math.max(await registryBorn(mei), dawn ? await registryBorn(dawn) : 0);
      await moveTo(born + n * DAY_S + 3_600);
    };
    for (const n of [30, 100, 365] as const) {
      await step("W33", `day ${n}: Mei's and Dawn's keepsakes`, async () => {
        await atDay(n + 1);
        await keepsake(page, mei, "Mei", n);
        if (dawn) await keepsake(d.page, dawn, "Dawn", n);
      });
      if (n === 30) {
        await step(
          "W35",
          "the 满月 frame stood at home; the friend sees it; back after the raiser's reload",
          async () => {
            await toHome(page);
            await page.locator(".room-act", { hasText: "Decorate" }).click();
            const frame = page.locator(".decor-piece", { hasText: "Full-month portrait" });
            await frame.waitFor({ timeout: 120_000 });
            await frame.click();
            const box = await page.locator(".stage").boundingBox();
            if (!box) throw new Error("the room is not on the screen");
            await page.mouse.click(box.x + box.width * 0.62, box.y + box.height * 0.55);
            await page.locator(".decor-bar .btn.primary").first().click();
            await page.waitForTimeout(2_000);
            await shot(page, "w35-owner-frame-placed");
            await toHome(page);
            await page.waitForTimeout(6_000);
            await shot(page, "w35-owner-after-reload");
            await f.page.goto(`${ps.web[1]}/play.html?visit=${home}`, { waitUntil: "domcontentloaded" });
            await f.page.locator(".stage").waitFor({ timeout: 120_000 });
            await f.page.waitForTimeout(6_000);
            // the friend's own pet has had its month too: its party is closed first, as the friend would
            for (let i = 0; i < 3 && (await f.page.locator(".party-modal").count()); i++) {
              await f.page.locator(".party-modal .btn.primary").click();
              await f.page.waitForTimeout(800);
            }
            await away(f.page);
            await f.page.waitForTimeout(6_000);
            await shot(f.page, "w35-friend-sees-frame");
          },
        );
        await step("S04b", "the numbers page after two passes and the 满月 keepsakes", async () => {
          const nb = await numbers("keepsakes-30");
          for (const [look, text] of Object.entries(nb.page))
            check(
              "S04b",
              `${look}: keepsakes made equals the chain's ${nb.chain.keepsakesMade}`,
              text.includes(`满月 ${nb.chain.keepsakesMade}`),
              text,
            );
        });
      }
    }

    await step("S32", "the keepsake row, the three pages, the frame and the 长命锁 in four looks", async () => {
      for (const l of LOOKS) {
        await dress(page, l);
        await sheet(page, "me");
        const row = page.locator(".ks-row").last();
        // the row is drawn again as the wallet's keepsakes are read (HB4-5): its newest copy is scrolled to
        await row.locator(".ks-day.is-made .btn").first().waitFor({ timeout: 120_000 });
        await expect(async () => row.scrollIntoViewIfNeeded({ timeout: 2_000 })).toPass({ timeout: 30_000 });
        await page.waitForTimeout(600);
        await shot(page, `s32-row-${lookName(l)}`);
        const made = row.locator(".ks-day.is-made .btn");
        const k = await made.count();
        check("S32", `${lookName(l)}: three keepsakes on the row`, k === 3, k);
        for (let i = 0; i < k; i++) {
          await row.scrollIntoViewIfNeeded();
          await made.nth(i).click();
          await page.locator("img.ks-page").waitFor({ timeout: 120_000 });
          await page.waitForFunction(
            () => (document.querySelector("img.ks-page") as HTMLImageElement | null)?.complete,
          );
          await page.waitForTimeout(600);
          await shot(page, `s32-page-${i + 1}-${lookName(l)}`);
          await page.locator(".ks-page-card .btn.primary").click();
          await page.waitForTimeout(400);
        }
        // the 长命锁 is worn from the wardrobe after the 百日 keepsake
        const lock = page.locator(".wd-chip", { hasText: /longevity|长命锁/i }).first();
        if (await lock.count()) {
          await lock.scrollIntoViewIfNeeded();
          await lock.click();
          await page.waitForTimeout(800);
          await shot(page, `s32-lock-worn-${lookName(l)}`);
        } else check("S32", `${lookName(l)}: the 长命锁 is in the wardrobe`, false);
        await page.keyboard.press("Escape");
        await page.waitForTimeout(800);
        await shot(page, `s32-home-frame-${lookName(l)}`);
      }
      await dress(page, main);
    });

    await step("S04b", "the numbers page at the end", async () => {
      const nb = await numbers("end");
      for (const [look, text] of Object.entries(nb.page))
        check(
          "S04b",
          `${look}: keepsakes total equals the chain's ${nb.chain.keepsakesMade}`,
          text.includes(`Keepsakes made ${nb.chain.keepsakesMade}`) ||
            text.includes(`做好的成长纪念 ${nb.chain.keepsakesMade}`),
          text,
        );
    });

    for (const c of contexts) await c.close().catch(() => {});
    save();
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
