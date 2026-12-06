/**
 * Founder eggs (plan 47 A3), played on the fork. FounderEggs and FounderLook are deployed on the suite's fork by the
 * contracts' own script (a rehearsal: the registry's owner impersonated, the sale opened a day ago so the holders' day
 * is over), and a server and two games are started against that deployment, as the real site would run once the
 * record names the eggs. Then, as players would:
 *   - buying: the card on the egg screen shows the price and the count; two eggs bought at the price shown, the count
 *     falls by two and the contract holds exactly 0.2 OKB more; a third egg for the same wallet is not offered (F3), in words;
 *   - hatching from an egg: the fourth choice, the confirm screen that says it cannot be undone, the egg burned and the
 *     new pet founder #n on X Layer;
 *   - keeping as a founder: a pet raised on this device, kept from an egg on the Pet page;
 *   - crowning: a pet kept the ordinary way, given the founder's mark;
 *   - another player sees the dawn colours only when the server vouches: the founder number arrives in the live room
 *     only after the owner links the wallet that holds the pet.
 * Every write is to the local fork; every outcome is read back from the chain.
 */
import { parseAbi } from "viem";
import { type Browser, type Page } from "@playwright/test";
import { dismiss, expect, sheet, test } from "../fixtures";
import { testAccount } from "../harness/run";
import { stop, waitFor } from "../harness/procs";
import { type Founders, startFounders } from "../helpers/founders";

const eggsAbi = parseAbi([
  "function numberOf(uint256) view returns (uint256)",
  "function boughtBy(address) view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "function ownerOf(uint256) view returns (address)",
  "function sold() view returns (uint256)",
]);
interface Player {
  page: Page;
  errors: string[];
  close: () => Promise<void>;
}

/** A fresh browser on one of the founders' games, every console and page error kept to fail the test. */
async function open(browser: Browser, web: string, lang: "en" | "zh" = "en"): Promise<Player> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: lang === "zh" ? "zh-CN" : "en-US",
  });
  await ctx.addInitScript(
    `if (location.protocol.startsWith("http")) { localStorage.setItem('lingxi.reveal.v1','1'); localStorage.setItem('lingxi.lang','${lang}'); }`,
  );
  const errors: string[] = [];
  ctx.on("page", (p) => {
    p.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 200)));
    p.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
  });
  const page = await ctx.newPage();
  await page.goto(`${web}/play.html`);
  await page.locator(".hatch").first().waitFor({ timeout: 120_000 });
  return { page, errors, close: () => ctx.close() };
}

async function hatchPlain(page: Page, name: string) {
  await page.fill("#pet-name", name);
  await page.click(".hatch-go");
  await page.locator(".stage").waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1_200);
  await dismiss(page);
}

async function buy(page: Page, quantity: number) {
  const card = page.locator(".founder-card");
  await card.waitFor();
  if (quantity > 1) await card.locator(".founder-qty button", { hasText: String(quantity) }).click();
  await card.locator(".founder-buy .btn.primary").click();
}

let f: Founders;
/** the founder's owner (test 1) and another player with a pet of its own (test 2), kept open for the live room */
let owner: Player | null = null;
let guest: Player | null = null;

test.describe.serial("founder eggs on the fork", () => {
  test.beforeAll(async ({ run }) => {
    test.setTimeout(30 * 60_000);
    f = await startFounders(run);
  });
  test.afterAll(async () => {
    await owner?.close();
    await guest?.close();
    for (const p of [...(f?.procs ?? [])].reverse()) stop(p);
  });

  test("buying: the price shown is paid, the count falls, a third egg is refused, and an egg hatches a founder", async ({
    browser,
  }) => {
    test.setTimeout(10 * 60_000);
    const me = testAccount(0).address;
    const p = await open(browser, f.web[0]!);
    const card = p.page.locator(".founder-card");
    await expect(card).toContainText("0.1 OKB each");
    await expect(card).toContainText("400 of 419 left");
    const before = await f.pub.getBalance({ address: f.eggs });

    await test.step("two eggs bought at the price shown", async () => {
      await buy(p.page, 2);
      await expect(card.locator(".founder-note.ok")).toContainText("#1 and #2", { timeout: 300_000 });
      await expect(card).toContainText("398 of 419 left");
      expect(await f.pub.getBalance({ address: f.eggs })).toBe(before + 2n * 10n ** 17n);
      expect(await f.pub.readContract({ address: f.eggs, abi: eggsAbi, functionName: "boughtBy", args: [me] })).toBe(
        2n,
      );
    });

    await test.step("a third egg for the same wallet is not offered, and the card says why (F3)", async () => {
      const okb = await f.pub.getBalance({ address: f.eggs });
      await expect(card.locator(".founder-full")).toContainText("as many as one wallet may buy");
      await expect(card.locator(".founder-buy")).toHaveCount(0);
      expect(await f.pub.getBalance({ address: f.eggs })).toBe(okb);
    });

    await test.step("the fourth choice hatches the pet from egg #1, after a confirm that says it cannot be undone", async () => {
      await p.page.locator(".founder-choice").click();
      await p.page.fill("#pet-name", "Dawn");
      await expect(p.page.locator(".hatch-go")).toContainText("from egg #1");
      await p.page.click(".hatch-go");
      const confirm = p.page.locator(".founder-confirm");
      await expect(confirm).toContainText("cannot be undone");
      await expect(confirm).toContainText("#1 / 419");
      await confirm.locator(".btn.primary").click();
      await p.page.locator(".stage").waitFor({ timeout: 60_000 });
      await expect(p.page.locator(".founder-task")).toContainText("founder #1", { timeout: 180_000 });
      // the egg is burned, and the pet the registry made carries number 1
      await expect(
        f.pub.readContract({ address: f.eggs, abi: eggsAbi, functionName: "ownerOf", args: [1n] }),
      ).rejects.toThrow();
      const rec = await p.page.evaluate(
        () => Object.values(JSON.parse(localStorage.getItem("lingxi.chain.v2") ?? "{}"))[0],
      );
      const petId = BigInt((rec as { petId: string }).petId);
      expect(await f.pub.readContract({ address: f.eggs, abi: eggsAbi, functionName: "numberOf", args: [petId] })).toBe(
        1n,
      );
      expect((rec as { founder?: number }).founder).toBe(1);
    });

    await test.step("the Pet page shows its number, linking to its proof, and the proof page says it", async () => {
      await dismiss(p.page);
      await sheet(p.page, "me");
      const row = p.page.locator(".founder-row").first();
      await expect(row).toContainText("Founder #1 / 419");
      const proof = await row.locator("a[href^='verify.html#']").getAttribute("href");
      await p.page.goto(`${f.web[0]}/${proof}`);
      await expect(p.page.getByTestId("founder-number")).toContainText("Founder #1 / 419", { timeout: 120_000 });
      await expect(p.page.locator(".v-picture .v-ok")).toBeVisible({ timeout: 120_000 });
      // back home, where the last test has another player visit
      await p.page.goto(`${f.web[0]}/play.html`);
      await p.page.locator(".stage").waitFor({ timeout: 60_000 });
      await dismiss(p.page);
    });
    expect(p.errors).toEqual([]);
    owner = p;
  });

  test("keeping as a founder: a pet raised on this device is kept on X Layer from an egg", async ({ browser }) => {
    test.setTimeout(10 * 60_000);
    const p = await open(browser, f.web[1]!, "zh");
    await buy(p.page, 1);
    await expect(p.page.locator(".founder-note.ok")).toContainText("#3", { timeout: 300_000 });
    await hatchPlain(p.page, "晨光");
    await sheet(p.page, "me");
    const row = p.page.locator(".founder-row", { hasText: "创始蛋 #3" });
    await row.locator(".btn.primary").click();
    const confirm = p.page.locator(".founder-confirm");
    await expect(confirm).toContainText("不能退回");
    await confirm.locator(".btn.primary").click();
    await expect(p.page.locator(".founder-row b", { hasText: "创始 #3 / 419" })).toBeVisible({ timeout: 180_000 });
    const rec = await p.page.evaluate(
      () => Object.values(JSON.parse(localStorage.getItem("lingxi.chain.v2") ?? "{}"))[0],
    );
    const petId = BigInt((rec as { petId: string }).petId);
    expect(await f.pub.readContract({ address: f.eggs, abi: eggsAbi, functionName: "numberOf", args: [petId] })).toBe(
      3n,
    );
    expect(p.errors).toEqual([]);
    guest = p;
  });

  test("crowning: a pet kept the ordinary way is given the founder's mark", async ({ browser }) => {
    test.setTimeout(10 * 60_000);
    const p = await open(browser, f.web[2]!);
    await buy(p.page, 1);
    await expect(p.page.locator(".founder-note.ok")).toContainText("#4", { timeout: 300_000 });
    await hatchPlain(p.page, "Ember");
    await sheet(p.page, "me");
    await p.page.locator(".chainpanel.onchain [data-hint=keep]").last().click();
    await expect(p.page.locator(".chainpanel.onchain .chain-row")).toBeVisible({ timeout: 180_000 });
    const crown = p.page.locator(".founder-row", { hasText: "founder's mark" });
    await crown.locator(".btn.primary").click();
    await p.page.locator(".founder-confirm .btn.primary").click();
    await expect(p.page.locator(".founder-row b", { hasText: "Founder #4 / 419" })).toBeVisible({ timeout: 180_000 });
    const rec = await p.page.evaluate(
      () => Object.values(JSON.parse(localStorage.getItem("lingxi.chain.v2") ?? "{}"))[0],
    );
    const petId = BigInt((rec as { petId: string }).petId);
    expect(await f.pub.readContract({ address: f.eggs, abi: eggsAbi, functionName: "numberOf", args: [petId] })).toBe(
      4n,
    );
    // a used egg cannot be used again: the pet is a founder already, and the card no longer offers the mark
    await expect(p.page.locator(".founder-row", { hasText: "founder's mark" })).toHaveCount(0);
    await p.close();
    expect(p.errors).toEqual([]);
  });

  test("the founders' wall lists every founder, and another player sees a founder only when the server vouches", async ({
    browser,
  }) => {
    test.setTimeout(10 * 60_000);
    // the server's index waits for 20 blocks after an event; the fork makes a block only for a transaction
    await f.pub.request({ method: "anvil_mine" as never, params: ["0x19"] as never });
    // the wall is a heavy read the server limits to 30 a minute for each caller (readLimits.ts), and this test calls
    // from the same machine as the page: asked every 500 ms it spent the page's share, and the wall read "busy" (CI
    // 47645898827). As helpers/plan47.ts does, it is asked every 5 s and the minute is let pass before the page opens.
    const asked = Date.now();
    await waitFor(
      "the index to read three founders",
      async () => {
        await new Promise((r) => setTimeout(r, 5_000));
        const a = (await (await fetch(`${f.api}/api/founders`)).json()) as { founders?: unknown[] };
        return a.founders?.length === 3;
      },
      180_000,
    );
    await new Promise((r) => setTimeout(r, Math.max(0, 61_000 - (Date.now() - asked))));
    const wall = await open(browser, f.web[1]!);
    await wall.page.goto(`${f.web[1]}/founders.html`);
    await expect(wall.page.locator(".fw-card")).toHaveCount(3);
    await expect(wall.page.locator(".fw-card").first()).toContainText("#1");
    await wall.close();
    expect(wall.errors).toEqual([]);

    // player 1 visits the founder's owner (player 0) at home, watching what the server says in the live room
    if (!owner || !guest) throw new Error("the earlier tests' players are not open");
    const home = await owner.page.evaluate(() => localStorage.getItem("lingxi.player.v1"));
    const seen: Array<{ founder?: number }> = [];
    guest.page.on("websocket", (ws) =>
      ws.on("framereceived", (fr) => {
        try {
          const m = JSON.parse(String(fr.payload)) as {
            t: string;
            members?: Array<{ founder?: number }>;
            member?: { founder?: number };
            founder?: number;
          };
          if (m.t === "room") seen.push(...(m.members ?? []));
          if (m.t === "joined" && m.member) seen.push(m.member);
          if (m.t === "founder") seen.push(m);
        } catch {
          // a frame that is not JSON says nothing about founders
        }
      }),
    );
    await guest.page.goto(`${f.web[1]}/play.html?visit=${home}`, { waitUntil: "domcontentloaded" });
    await guest.page.locator(".stage").waitFor({ timeout: 120_000 });
    await guest.page.waitForTimeout(8_000);
    expect(
      seen.some((x) => (x.founder ?? 0) > 0),
      "no number before a wallet is linked",
    ).toBe(false);
    // the owner links the wallet that holds the pet (a signature, never a transaction), from the Pet page's shops
    await sheet(owner.page, "me");
    await owner.page.locator(".me-parts-jump").nth(1).click();
    const link = owner.page.getByRole("button", { name: "Link a wallet" });
    for (let i = 0; i < 10 && !(await link.count()); i++) await owner.page.mouse.wheel(0, 600);
    await link.click();
    await expect(owner.page.locator(".extras")).toContainText("Linked", { timeout: 60_000 });
    await expect.poll(() => seen.some((x) => x.founder === 1), { timeout: 60_000 }).toBe(true);
    expect(owner.errors).toEqual([]);
    expect(guest.errors).toEqual([]);
  });
});
