/**
 * The season pass and the courtyard (plan 47 A4), played on the fork. SeasonPass is deployed on the suite's fork by its
 * own script (a rehearsal), with its Blossom and Lantern editions, and a server and two games are started against that
 * deployment, as the real site would run once the record names the pass. The fork's clock is the real one, inside
 * Blossom Weeks (to 13 December 2026); if a run falls in another season, the edition on sale is that season's. Then, as
 * players would:
 *   - buying: the season line opens the season's sheet; the pass bought at the price shown, the contract holds exactly
 *     the price more, the wallet holds the pass and one copy of each of its five pieces;
 *   - the pieces and the courtyard: the outfit in the wardrobe gives its set title, a home piece goes into the
 *     courtyard's own spaces, and to the pet's mind it is still Home;
 *   - refusals: a second pass for the same wallet, and a season's pass out of its season (the next season's edition,
 *     bought straight from the contract), each refused with nothing taken;
 *   - a friend visits: the courtyard is shown to them only once the owner links the wallet that holds the pass.
 * Every write is to the local fork; every outcome is read back from the chain.
 */
import { parseAbi } from "viem";
import { type Browser, type Page } from "@playwright/test";
import { dismiss, expect, sheet, test } from "../fixtures";
import { testAccount } from "../harness/run";
import { stop, waitFor } from "../harness/procs";
import { type Passes, startPasses } from "../helpers/passes";

const passAbi = parseAbi([
  "function passesOf(address) view returns (bool[])",
  "function seasonNow() view returns (uint8)",
  "function editions() view returns (uint256)",
  "function market() view returns (address)",
  "function edition(uint256) view returns ((uint8 season, uint96 price, uint32 sold, uint256[5] items))",
]);
const marketAbi = parseAbi(["function balanceOf(address, uint256) view returns (uint256)"]);
const SEASONS = ["blossom", "lantern", "harvest", "frost"] as const;

interface Player {
  page: Page;
  errors: string[];
  close: () => Promise<void>;
}

async function open(browser: Browser, web: string, url = "/play.html"): Promise<Player> {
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
  await page.goto(`${web}${url}`);
  return { page, errors, close: () => ctx.close() };
}

async function hatch(page: Page, name: string) {
  await page.locator(".hatch").first().waitFor({ timeout: 120_000 });
  await page.fill("#pet-name", name);
  await page.click(".hatch-go");
  await page.locator(".stage").waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1_200);
  await dismiss(page);
}

let ps: Passes;
let owner: Player | null = null;

test.describe.serial("the season pass on the fork", () => {
  test.beforeAll(async ({ run }) => {
    test.setTimeout(30 * 60_000);
    ps = await startPasses(run);
  });
  test.afterAll(async () => {
    await owner?.close();
    for (const p of [...(ps?.procs ?? [])].reverse()) stop(p);
  });

  test("buying from the season sheet: the price shown is paid, the pass and its five pieces arrive", async ({
    browser,
  }) => {
    test.setTimeout(10 * 60_000);
    const me = testAccount(0).address;
    const season = SEASONS[await ps.pub.readContract({ address: ps.pass, abi: passAbi, functionName: "seasonNow" })]!;
    owner = await open(browser, ps.web[0]!);
    await hatch(owner.page, "Pip");
    await owner.page.locator(".season-open").click();
    const card = owner.page.locator(".pass-card");
    await expect(card).toContainText("0.1 OKB, once");
    const before = await ps.pub.getBalance({ address: ps.pass });
    await card.locator(".pass-buy .btn.primary").click();
    await expect(card.locator(".pass-note.ok")).toContainText("is yours for good", { timeout: 300_000 });
    expect(await ps.pub.getBalance({ address: ps.pass })).toBe(before + 10n ** 17n);
    const held = await ps.pub.readContract({ address: ps.pass, abi: passAbi, functionName: "passesOf", args: [me] });
    expect(held.filter(Boolean)).toHaveLength(1);
    const market = await ps.pub.readContract({ address: ps.pass, abi: passAbi, functionName: "market" });
    for (const [piece, id] of Object.entries(ps.items[season] ?? {})) {
      expect(
        await ps.pub.readContract({
          address: market,
          abi: marketAbi,
          functionName: "balanceOf",
          args: [me, BigInt(id)],
        }),
        piece,
      ).toBe(1n);
    }

    await test.step("a second pass for the same wallet is refused before anything is signed", async () => {
      await card.locator(".pass-held .link").click();
      await card.locator(".pass-friend input").fill(me);
      await card.locator(".pass-buy .btn.primary").click();
      await expect(card.locator(".pass-note.bad")).toContainText("already holds this season's pass", {
        timeout: 60_000,
      });
      expect(await ps.pub.getBalance({ address: ps.pass })).toBe(before + 10n ** 17n);
    });
  });

  test("the pieces in the wardrobe and on the shelf, and the courtyard, still Home to the pet", async () => {
    test.setTimeout(5 * 60_000);
    if (!owner) throw new Error("the buying test's player is not open");
    const { page } = owner;
    await page.keyboard.press("Escape");
    const yard = page.locator(".room-act", { hasText: "Courtyard" });
    await yard.waitFor({ timeout: 120_000 });
    await yard.click();
    await expect(page.locator(".room-name")).toContainText("Courtyard");
    await page.locator(".room-act", { hasText: "Decorate" }).click();
    const piece = page
      .locator(".decor-piece")
      .filter({ hasText: /Blossom branch vase|Lantern string/ })
      .first();
    await piece.click();
    const box = await page.locator(".stage").boundingBox();
    if (!box) throw new Error("the room is not on the screen");
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.62);
    await expect(page.locator(".decor-count")).toContainText("Courtyard 1 of 8");
    await page.locator(".decor-bar .btn.primary").first().click();
    // to the pet's mind and the world, still Home
    const room = await page.evaluate(() => JSON.parse(localStorage.getItem("lingxi.world.v1") ?? "{}").room);
    expect(room).toBe(65);
    await sheet(page, "me");
    const wear = page.locator(".wd-season .wd-chip").first();
    await wear.click();
    await expect(page.locator(".wd-title")).toContainText(/Blossom watcher|Lantern bearer/);
    expect(owner.errors).toEqual([]);
  });

  test("a season's pass is refused out of its season, with nothing taken", async () => {
    const now = await ps.pub.readContract({ address: ps.pass, abi: passAbi, functionName: "seasonNow" });
    const n = Number(await ps.pub.readContract({ address: ps.pass, abi: passAbi, functionName: "editions" }));
    let off = 0n;
    for (let i = 1; i <= n; i++) {
      const e = await ps.pub.readContract({
        address: ps.pass,
        abi: passAbi,
        functionName: "edition",
        args: [BigInt(i)],
      });
      if (e.season !== now) off = BigInt(i);
    }
    expect(off).toBeGreaterThan(0n);
    const before = await ps.pub.getBalance({ address: ps.pass });
    await expect(
      ps.pub.simulateContract({
        address: ps.pass,
        abi: parseAbi([
          "function buy(uint256 id, address to, uint96 expectedPrice) payable",
          "error NotInSeason(uint8 want, uint8 now)",
        ]),
        functionName: "buy",
        args: [off, testAccount(1).address, 10n ** 17n],
        account: testAccount(1).address,
        value: 10n ** 17n,
      }),
    ).rejects.toThrow(/NotInSeason/);
    expect(await ps.pub.getBalance({ address: ps.pass })).toBe(before);
  });

  test("a friend visiting sees the courtyard only once the owner's wallet that holds the pass is linked", async ({
    browser,
  }) => {
    test.setTimeout(10 * 60_000);
    if (!owner) throw new Error("the buying test's player is not open");
    const home = await owner.page.evaluate(() => localStorage.getItem("lingxi.player.v1"));
    const guest = await open(browser, ps.web[1]!);
    await hatch(guest.page, "Tofu");
    await guest.page.goto(`${ps.web[1]}/play.html?visit=${home}`, { waitUntil: "domcontentloaded" });
    await guest.page.locator(".stage").waitFor({ timeout: 120_000 });
    await guest.page.waitForTimeout(8_000);
    await expect(guest.page.locator(".room-act", { hasText: "Courtyard" })).toHaveCount(0);
    // the owner links the wallet that holds the pass (a signature, never a transaction)
    await sheet(owner.page, "me");
    await owner.page.locator(".me-parts-jump").nth(1).click();
    const link = owner.page.getByRole("button", { name: "Link a wallet" });
    for (let i = 0; i < 10 && !(await link.count()); i++) await owner.page.mouse.wheel(0, 600);
    await link.click();
    await expect(owner.page.locator(".extras")).toContainText("Linked", { timeout: 60_000 });
    // the owner's game shares its home again; the friend is shown the courtyard and steps in
    await owner.page.reload();
    await owner.page.locator(".stage").waitFor({ timeout: 120_000 });
    await waitFor(
      "the courtyard to reach the friend",
      async () => (await guest.page.locator(".room-act", { hasText: "Courtyard" }).count()) > 0,
      180_000,
    );
    await guest.page.locator(".room-act", { hasText: "Courtyard" }).click();
    await expect(guest.page.locator(".room-name")).toContainText("A friend's courtyard");
    expect(owner.errors).toEqual([]);
    expect(guest.errors).toEqual([]);
    await guest.close();
  });
});
