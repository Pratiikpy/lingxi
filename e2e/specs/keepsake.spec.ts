/**
 * Growing-up keepsakes (plan 47 A5), played on the fork. Keepsakes is deployed on the suite's fork by its own script (a
 * rehearsal) and a game is started against it with no server, so the game's clock is X Layer's latest block: moving the
 * fork's clock moves the pet's days as well, and time is tested by moving the clock, never by editing a pet (done check
 * 6). The fork is snapshotted first and put back after, clock and all, so no later spec sees the months that passed.
 * As a player would:
 *   - a pet kept on X Layer: its 满月 keepsake not open yet, and the contract refuses one made early;
 *   - 31 days on: the 满月 party plays once at home, red eggs are in the bag, a letter is in the mailbox;
 *   - making the keepsake before a save of that day is refused in words with nothing taken; after saving, it is made
 *     at the price shown, its page is drawn by the chain, its frame is on the Decorate shelf;
 *   - a second keepsake for the same day, and moving one to another wallet, are refused by the contract.
 * Every write is to the local fork; every outcome is read back from the chain.
 */
import { parseAbi } from "viem";
import { type Page } from "@playwright/test";
import { dismiss, expect, sheet, test } from "../fixtures";
import { testAccount } from "../harness/run";
import { stop } from "../harness/procs";
import { type Passes, moveClock, startPasses } from "../helpers/passes";

const keepAbi = parseAbi([
  "function made(uint256 petId, uint256 day) view returns (uint256)",
  "function ownerOf(uint256) view returns (address)",
  "function make(uint256 petId, uint16 day, uint256 expectedPrice) payable",
  "function transferFrom(address from, address to, uint256 id)",
  // the contract's own errors, with their arguments, so a refusal decodes by name
  "error TooEarly(uint256 readyAt)",
  "error AlreadyMade()",
  "error NotTransferable()",
  "error NotSaved(uint32 savedDay)",
]);
const RED_EGG = 7301;
const PRICE = 5n * 10n ** 16n;

let ks: Passes;
let snapshot: string | null = null;

async function petIdOf(page: Page): Promise<bigint> {
  const rec = await page.evaluate(() => localStorage.getItem("lingxi.chain.v2"));
  const id = /"petId":"(\d+)"/.exec(rec ?? "")?.[1];
  if (!id) throw new Error("the pet has no record on X Layer");
  return BigInt(id);
}

test.describe.serial("growing-up keepsakes on the fork", () => {
  test.beforeAll(async ({ run }) => {
    test.setTimeout(30 * 60_000);
    ks = await startPasses(run, { wallets: [2], serverless: true });
    snapshot = (await ks.pub.request({ method: "evm_snapshot" as never, params: [] as never })) as string;
  });
  test.afterAll(async () => {
    // the fork goes back to where it was, and its clock to now, for every spec after this one
    if (snapshot) await ks.pub.request({ method: "evm_revert" as never, params: [snapshot] as never });
    await ks.pub.request({ method: "evm_setTime" as never, params: [Math.floor(Date.now() / 1000)] as never });
    await ks.pub.request({ method: "evm_mine" as never, params: [] as never });
    for (const p of [...(ks?.procs ?? [])].reverse()) stop(p);
  });

  test("a kept pet's 满月: too early, then the party, the eggs, the letter, the keepsake, its page and its frame", async ({
    browser,
  }) => {
    test.setTimeout(20 * 60_000);
    const me = testAccount(2).address;
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "en-US" });
    await ctx.addInitScript(
      `if (location.protocol.startsWith("http")) { localStorage.setItem('lingxi.reveal.v1','1'); localStorage.setItem('lingxi.lang','en'); }`,
    );
    const errors: string[] = [];
    ctx.on("page", (p) => {
      p.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 200)));
      p.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
    });
    const page = await ctx.newPage();
    await page.goto(`${ks.web[0]}/play.html`);
    await page.locator(".hatch").first().waitFor({ timeout: 120_000 });
    await page.fill("#pet-name", "Bao");
    await page.click(".hatch-go");
    await page.locator(".stage").waitFor({ timeout: 60_000 });
    await page.waitForTimeout(1_200);
    await dismiss(page);

    await test.step("kept on X Layer; the keepsake is not open yet, and the contract refuses one made early", async () => {
      await sheet(page, "me");
      await page.getByRole("button", { name: /Keep Bao on X Layer/ }).click();
      await page.getByRole("button", { name: /Save today on chain/ }).waitFor({ timeout: 300_000 });
      const row = page.locator(".ks-row").last();
      await expect(row).toContainText("Keepsake opens on X Layer", { timeout: 60_000 });
      await expect(row.locator(".ks-day.is-ready")).toHaveCount(0);
      const pet = await petIdOf(page);
      await expect(
        ks.pub.simulateContract({
          address: ks.keepsakes,
          abi: keepAbi,
          functionName: "make",
          args: [pet, 30, PRICE],
          account: me,
          value: PRICE,
        }),
      ).rejects.toThrow(/TooEarly/);
    });

    await test.step("31 days on: the 满月 party plays once at home, with red eggs and a letter", async () => {
      await moveClock(ks.pub, 31);
      await page.reload();
      // HB9-1 (harness): a month away opens on "While you were away", and the party waits for it to close (HB5-1), as
      // a player sees it: the welcome back first, then the party
      const away = page.getByRole("dialog", { name: /While you were away/ });
      await away.waitFor({ timeout: 120_000 });
      await expect(page.locator(".party-modal")).toHaveCount(0);
      await away.getByRole("button", { name: /Welcome back/ }).click();
      await expect(away).toHaveCount(0);
      await page.locator(".party-modal").waitFor({ timeout: 60_000 });
      await expect(page.locator(".party-modal")).toContainText("full month");
      await page.locator(".party-modal .btn.primary").click();
      const bag = await page.evaluate(
        (item) => JSON.parse(localStorage.getItem("lingxi.world.v1") ?? "{}").bag?.[item] ?? 0,
        RED_EGG,
      );
      expect(bag).toBe(2);
      const mail = await page.evaluate(() => localStorage.getItem("lingxi.mail.v1") ?? "");
      expect(mail).toContain("one month old");
      // once: a reload plays no second party
      await page.reload();
      await page.locator(".stage").waitFor({ timeout: 120_000 });
      await page.waitForTimeout(4_000);
      await expect(page.locator(".party-modal")).toHaveCount(0);
    });

    await test.step("before a save of the day it is refused in words; after saving, made at the price shown", async () => {
      await sheet(page, "me");
      const row = page.locator(".ks-row").last();
      await row.locator(".ks-day.is-ready .btn.primary").click();
      const before = await ks.pub.getBalance({ address: ks.keepsakes });
      await page.locator(".fam-modal .btn.primary").click();
      await expect(row.locator(".ks-note.bad")).toContainText("doesn't have a save from that day", { timeout: 60_000 });
      expect(await ks.pub.getBalance({ address: ks.keepsakes })).toBe(before);
      await page.getByRole("button", { name: /Save today on chain/ }).click();
      await page.waitForTimeout(20_000);
      await row.locator(".ks-day.is-ready .btn.primary").click();
      await expect(page.locator(".fam-modal")).toContainText("0.05 OKB");
      await page.locator(".fam-modal .btn.primary").click();
      await page.locator(".ks-page").waitFor({ timeout: 300_000 });
      expect(await ks.pub.getBalance({ address: ks.keepsakes })).toBe(before + PRICE);
      const pet = await petIdOf(page);
      const id = await ks.pub.readContract({
        address: ks.keepsakes,
        abi: keepAbi,
        functionName: "made",
        args: [pet, 30n],
      });
      expect(id).toBeGreaterThan(0n);
      expect(
        await ks.pub.readContract({ address: ks.keepsakes, abi: keepAbi, functionName: "ownerOf", args: [id] }),
      ).toBe(me);
      await page.locator(".ks-page-card .btn.primary").click();
      await expect(row).toContainText(`See keepsake #${id}`);

      // a second for the same day, and moving it to another wallet, are refused
      await expect(
        ks.pub.simulateContract({
          address: ks.keepsakes,
          abi: keepAbi,
          functionName: "make",
          args: [pet, 30, PRICE],
          account: me,
          value: PRICE,
        }),
      ).rejects.toThrow(/AlreadyMade/);
      await expect(
        ks.pub.simulateContract({
          address: ks.keepsakes,
          abi: keepAbi,
          functionName: "transferFrom",
          args: [me, testAccount(1).address, id],
          account: me,
        }),
      ).rejects.toThrow(/NotTransferable/);
    });

    await test.step("its frame is on the Decorate shelf and stands at home", async () => {
      await page.keyboard.press("Escape");
      await page.locator(".room-act", { hasText: "Decorate" }).click();
      const frame = page.locator(".decor-piece", { hasText: "Full-month portrait" });
      await frame.waitFor({ timeout: 120_000 });
      await frame.click();
      const box = await page.locator(".stage").boundingBox();
      if (!box) throw new Error("the room is not on the screen");
      await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.6);
      const placed = await page.evaluate(() => localStorage.getItem("lingxi.world.v1") ?? "");
      expect(placed).toContain("frame-30");
    });
    expect(errors).toEqual([]);
    await ctx.close();
  });
});
