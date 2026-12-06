/**
 * Plan 47's pages and sheets for the page-wide suites (a11y, page-meta, journeys 25 and 30; Half B rows S12, X04,
 * X11b, S05b): the founder eggs, the season pass and the keepsakes deployed on the suite's fork by their own scripts
 * (helpers/passes.ts with `founders`), a server and one game against that deployment, and the state a stranger finds a
 * month in, made as a player makes it, in a browser:
 *   - wallet 0 buys two founder eggs from the egg screen's card and hatches "Dawn" from egg #1 (founder #1, kept on X
 *     Layer by the hatch), so the wall has a founder, the proof page and the tree a founder's rows, and the wallet still
 *     holds egg #2 for the hatch screen's fourth choice;
 *   - the same wallet buys this season's pass from the season sheet, so its courtyard is open;
 *   - the server's index has read the founder (20 blocks mined after the event).
 * A second game signs with wallet 1, which has bought nothing, for the cards that offer to buy.
 * The device that raised Dawn is kept (`owner`), for the screens only its raiser sees: the Pet page's founder row and
 * its 成长纪念 row with the keepsake ready to make. Every write is to the local fork.
 */
import { type Browser } from "@playwright/test";
import { testAccount, type Run } from "../harness/run";
import { stop, waitFor } from "../harness/procs";
import { type Passes, startPasses } from "./passes";

export interface Plan47 extends Passes {
  /** the game, signing with wallet 0 (Dawn's raiser and the pass holder) */
  game: string;
  /** a second game, signing with wallet 1, which has bought nothing: the sale card and the pass card offer to buy */
  buyer: string;
  /** Dawn, founder #1 */
  founderPet: string;
  /** the browser state of the device that raised Dawn (its save and its X Layer record) */
  owner: Awaited<ReturnType<import("@playwright/test").BrowserContext["storageState"]>>;
  /** what a fresh device of the pass holder's runs first, so its game reads the courtyard from that wallet */
  passWalletInit: string;
}

export async function startPlan47(run: Run, browser: Browser): Promise<Plan47> {
  const ps = await startPasses(run, { founders: true, wallets: [0, 1] });
  try {
    const game = ps.web[0]!;
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "en-US" });
    await ctx.addInitScript(
      `if (location.protocol.startsWith("http")) { localStorage.setItem('lingxi.reveal.v1','1'); localStorage.setItem('lingxi.lang','en'); }`,
    );
    const page = await ctx.newPage();
    await page.goto(`${game}/play.html`);
    await page.locator(".hatch").first().waitFor({ timeout: 120_000 });
    // two founder eggs from the egg screen's card, as founder.spec buys them
    const card = page.locator(".founder-card");
    await card.waitFor({ timeout: 120_000 });
    await card.locator(".founder-qty button", { hasText: "2" }).click();
    await card.locator(".founder-buy .btn.primary").click();
    await card.locator(".founder-note.ok", { hasText: "#1 and #2" }).waitFor({ timeout: 300_000 });
    // Dawn hatches from egg #1, after the confirm
    await page.locator(".founder-choice").click();
    await page.fill("#pet-name", "Dawn");
    await page.click(".hatch-go");
    await page.locator(".founder-confirm .btn.primary").click();
    await page.locator(".stage").waitFor({ timeout: 60_000 });
    await page.locator(".founder-task", { hasText: "founder #1" }).waitFor({ timeout: 180_000 });
    const rec = await page.evaluate(
      () => Object.values(JSON.parse(localStorage.getItem("lingxi.chain.v2") ?? "{}"))[0],
    );
    const founderPet = (rec as { petId?: string } | undefined)?.petId;
    if (!founderPet) throw new Error("Dawn has no record on X Layer after hatching from the egg");
    // this season's pass from the season sheet, as season-pass.spec buys it
    for (let i = 0; i < 4 && (await page.locator(".fam-modal, .welcome-card").count()); i++) {
      await page.keyboard.press("Escape");
      if (await page.locator(".welcome-card").count()) await page.locator(".welcome-card .btn").last().click();
      await page.waitForTimeout(300);
    }
    await page.locator(".season-open").click();
    const pass = page.locator(".pass-card");
    await pass.locator(".pass-buy .btn.primary").click();
    await pass.locator(".pass-note.ok", { hasText: "is yours for good" }).waitFor({ timeout: 300_000 });
    await page.keyboard.press("Escape");
    const owner = await ctx.storageState();
    await ctx.close();
    // the server's index waits for 20 blocks after an event; the fork makes a block only for a transaction
    await ps.pub.request({ method: "anvil_mine" as never, params: ["0x19"] as never });
    // the wall is a heavy read the server limits to 30 a minute for each caller (readLimits.ts), and the suite's pages
    // call from this same machine: it is asked every 5 s, and the minute is let pass before the pages are opened
    const asked = Date.now();
    await waitFor(
      "the index to read founder #1",
      async () => {
        await new Promise((r) => setTimeout(r, 5_000));
        const a = (await (await fetch(`${ps.api}/api/founders`)).json()) as { founders?: unknown[] };
        return a.founders?.length === 1;
      },
      180_000,
    );
    await new Promise((r) => setTimeout(r, Math.max(0, 61_000 - (Date.now() - asked))));
    const wallet = testAccount(0).address.toLowerCase();
    return {
      ...ps,
      game,
      buyer: ps.web[1]!,
      founderPet,
      owner,
      passWalletInit: `localStorage.setItem('lingxi.passWallet.v1','${wallet}');`,
    };
  } catch (e) {
    for (const p of [...ps.procs].reverse()) stop(p);
    throw e;
  }
}

export function stopPlan47(p: Plan47): void {
  for (const x of [...p.procs].reverse()) stop(x);
}
