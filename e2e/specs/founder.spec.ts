/**
 * Founder eggs (plan 47 A3), played on the fork. FounderEggs and FounderLook are deployed on the suite's fork by the
 * contracts' own script (a rehearsal: the registry's owner impersonated, the sale opened a day ago so the holders' day
 * is over), and a server and two games are started against that deployment, as the real site would run once the
 * record names the eggs. Then, as players would:
 *   - buying: the card on the egg screen shows the price and the count; two eggs bought at the price shown, the count
 *     falls by two and the contract holds exactly 0.2 OKB more; a third egg for the same wallet is refused in words;
 *   - hatching from an egg: the fourth choice, the confirm screen that says it cannot be undone, the egg burned and the
 *     new pet founder #n on X Layer;
 *   - keeping as a founder: a pet raised on this device, kept from an egg on the Pet page;
 *   - crowning: a pet kept the ordinary way, given the founder's mark;
 *   - another player sees the dawn colours only when the server vouches: the founder number arrives in the live room
 *     only after the owner links the wallet that holds the pet.
 * Every write is to the local fork; every outcome is read back from the chain.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Address, type PublicClient, createPublicClient, http, parseAbi, toHex } from "viem";
import { type Browser, type Page } from "@playwright/test";
import { dismiss, expect, sheet, test } from "../fixtures";
import { ROOT, type Run, testAccount } from "../harness/run";
import { answers, freePort, start, stop, type Started, waitFor } from "../harness/procs";

const eggsAbi = parseAbi([
  "function numberOf(uint256) view returns (uint256)",
  "function boughtBy(address) view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "function ownerOf(uint256) view returns (address)",
  "function sold() view returns (uint256)",
]);
const keyOf = (i: number) => toHex(testAccount(i).getHdKey().privateKey!);
const node = process.execPath;
const tsx = join(ROOT, "node_modules/tsx/dist/cli.mjs");
const vite = join(ROOT, "apps/web/node_modules/vite/bin/vite.js");

interface Founders {
  eggs: Address;
  look: Address;
  block: number;
  api: string;
  web: string[];
  pub: PublicClient;
  procs: Array<Started & { child?: import("node:child_process").ChildProcess }>;
}

/** Deploys the founder eggs on the fork and starts a server and two games that know them. */
async function startFounders(run: Run): Promise<Founders> {
  const dir = join(run.dir, "founders");
  mkdirSync(join(dir, "stores", "diaries"), { recursive: true });
  const pub = createPublicClient({ transport: http(run.fork.rpc, { timeout: 180_000 }) }) as PublicClient;
  const file = join(dir, "deployment.json");
  const base = JSON.parse(readFileSync(join(run.dir, "deployment.json"), "utf8")) as Record<string, unknown>;
  writeFileSync(file, JSON.stringify(base, null, 2));
  // the fork's clock is the real one (the harness set it): the sale opened a day and an hour ago, so anyone may buy
  const opens = new Date(Number((await pub.getBlock()).timestamp) * 1000 - 25 * 3600_000).toISOString();
  const deploy = () =>
    spawnSync(
      node,
      [tsx, "scripts/deploy-founders.ts", "--deployment", file, "--opens", opens, "--rpc", run.fork.rpc, "--dry"],
      { cwd: join(ROOT, "packages/chain"), encoding: "utf8" },
    );
  // a fork busy with the servers' readings can time a transaction out; the rehearsal deploys afresh, so it is run again
  let out = deploy();
  if (!/FounderEggs 0x/.test(out.stdout)) out = deploy();
  const m = /FounderEggs (0x[0-9a-fA-F]{40}) \(block (\d+)\), FounderLook (0x[0-9a-fA-F]{40})/.exec(out.stdout);
  if (!m) throw new Error(`the founder eggs did not deploy on the fork: ${(out.stderr || out.stdout).slice(-600)}`);
  const eggs = m[1] as Address;
  const block = Number(m[2]);
  const look = m[3] as Address;
  writeFileSync(
    file,
    JSON.stringify({ ...base, founderEggs: eggs, founderEggsBlock: block, founderLook: look }, null, 2),
  );

  const procs: Founders["procs"] = [];
  const apiPort = await freePort();
  const api = `http://127.0.0.1:${apiPort}`;
  const webPorts = [await freePort(), await freePort(), await freePort()];
  const s = (f: string) => join(dir, "stores", f);
  writeFileSync(s("relayer.env"), `K=${keyOf(3)}\n`);
  const stores = Object.fromEntries(
    [
      "DECOR",
      "HOMES",
      "HISTORY",
      "SALES",
      "GOALS",
      "PAPERS",
      "SIT",
      "ARENA",
      "SEASON",
      "AGENT",
      "LIBRARY",
      "BRAIN",
      "PACKETS",
      "CIRCUITS",
      "CONSENTS",
      "PUSH",
      "SPONSOR",
      "MARKET_V1",
      "REFS",
      "VILLAGE",
      "POD_CLAIMS",
      "FOUNDERS",
    ].map((k) => [`LINGXI_${k}_STORE`, s(`${k.toLowerCase()}.json`)]),
  );
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...stores,
    PORT: String(apiPort),
    LINGXI_HOST: "127.0.0.1",
    LINGXI_RPC: run.fork.rpc,
    LINGXI_DEPLOYMENT: file,
    LINGXI_ORIGINS: webPorts.map((p) => `http://localhost:${p}`).join(","),
    LINGXI_REGISTRY_FROM: String(run.fork.block),
    LINGXI_PACKETS_FROM: String(run.fork.block),
    LINGXI_MARKET_OKB_FROM: String(run.fork.block),
    LINGXI_MARKET_BEM_FROM: String(run.fork.block),
    LINGXI_PROCESSOR_FROM: String(run.fork.block),
    LINGXI_CONSENTS_FROM: String(run.fork.block),
    LINGXI_FOUNDERS_FROM: String(block),
    LINGXI_TEAM_FILE: s("team.json"),
    LINGXI_LANE_FILE: s("lane.json"),
    LINGXI_DIARY_DIR: s("diaries"),
    LINGXI_DUELS_DIR: s("duels"),
    LINGXI_DAILY_FILE: s("daily.json"),
    LINGXI_STANDINGS_FILE: s("standings.json"),
    LINGXI_RELAY_QUOTA_FILE: s("relay-quota.json"),
    LINGXI_RELAYER_KEY_FILE: s("relayer.env"),
    LINGXI_RELAY_PER_HOUR: "1000",
    LINGXI_RELAY_NEWCOMER_SHARE: "1",
    LINGXI_SECRETS: join(dir, "no-secrets.env"),
    LINGXI_IP_KEY_FILE: join(dir, "ip-key"),
  };
  for (const k of [
    "LINGXI_VOUCHER_KEY_FILE",
    "LINGXI_PUSH_KEY_FILE",
    "LINGXI_STATIC",
    "LINGXI_TAPERELAY_KEY_FILE",
    "LINGXI_VILLAGE_KEY_FILE",
  ])
    delete env[k];
  const server = start("founder-server", node, [tsx, "src/server.ts"], {
    cwd: join(ROOT, "services/api"),
    env,
    log: join(dir, "server.log"),
  });
  procs.push(server);
  await waitFor("the founders' server", () => answers(`${api}/api/founders`), 120_000, server.log);
  // as the harness does for its own server (run.ts, P3a): the server's background readings fetch thousands of slots from
  // X Layer through the fork on their first pass, and a player's transaction waits behind them; specs start after
  await waitFor(
    "the founders' server's first pass",
    async () => {
      const h = (await (await fetch(`${api}/api/health`)).json()) as { detail?: { jobsRan?: Record<string, boolean> } };
      return Object.values(h.detail?.jobsRan ?? { none: false }).every(Boolean);
    },
    900_000,
    server.log,
  );
  const web: string[] = [];
  for (const [i, port] of webPorts.entries()) {
    const p = start(`founder-web${i}`, node, [vite, "--port", String(port), "--strictPort", "--host", "localhost"], {
      cwd: join(ROOT, "apps/web"),
      env: {
        ...process.env,
        LINGXI_E2E: "1",
        LINGXI_VITE_CACHE: join(dir, `vite-cache-${i}`),
        VITE_CHAIN: "rehearsal",
        VITE_RPC: run.fork.rpc,
        VITE_API_URL: api,
        VITE_LIVE_URL: `${api.replace("http", "ws")}/live`,
        VITE_DEV_KEY: keyOf(i),
        VITE_FOUNDER_EGGS: eggs,
        VITE_FOUNDER_LOOK: look,
        VITE_FOUNDER_EGGS_BLOCK: String(block),
      },
      log: join(dir, `web${i}.log`),
    });
    procs.push(p);
    const url = `http://localhost:${port}`;
    await waitFor(`the founders' game ${i}`, () => answers(`${url}/play.html`), 120_000, p.log);
    web.push(url);
  }
  return { eggs, look, block, api, web, pub, procs };
}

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

    await test.step("a third egg for the same wallet is refused, and nothing is taken", async () => {
      const okb = await f.pub.getBalance({ address: f.eggs });
      await buy(p.page, 1);
      await expect(card.locator(".founder-note.bad")).toContainText("as many founder eggs as one wallet may buy", {
        timeout: 60_000,
      });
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
    await waitFor(
      "the index to read three founders",
      async () =>
        ((await (await fetch(`${f.api}/api/founders`)).json()) as { founders: unknown[] }).founders.length === 3,
      180_000,
    );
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
