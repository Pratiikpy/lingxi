/**
 * Journey 21, wallet ways, with a real wallet extension: Rabby (RabbyHub/Rabby v0.94.16, its GitHub release, sha256
 * e217124786b10482896287e17308c0d1609db3e2084fd0f62cf2b7a54b114110, unpacked into e2e/fixtures/rabby/ext and ignored
 * by git), driven as a person drives it, after QA_MASTER_GUIDE and HUMAN_QA_AUTOMATION_GUIDE §4: a persistent Chrome
 * profile of its own, the first-run import of a throwaway key (test account 3 of the public test mnemonic, funded only
 * on the suite's fork), usage data left off, and X Layer's RPC in Rabby pointed at the fork, so nothing reaches
 * mainnet. The game is served without a built-in key, as a player gets it, against the fork and the suite's server.
 *
 * The player keeps a pet on X Layer with the wallet: the game asks Rabby for the account and the network, then for the
 * transaction; every popup is photographed before it is confirmed (what the player signs), and the result is read back
 * from the chain: the registry holds the pet, owned by the Rabby account.
 *
 * Desktop light English only: the wallet is a desktop browser's (the plan's full play), and Chrome extensions need a
 * headed window.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { type Page } from "@playwright/test";
import { parseAbi, toHex } from "viem";
import { RABBY_GAME_PORT, testAccount } from "../harness/run";
import { expect } from "../fixtures";
import { forkOf } from "../helpers/chain";
import { drainPopups as drain, launchRabby, serveWalletGame, setUpRabby } from "../helpers/rabby";
import { test } from "./play";
import { onTheGreen, openBoard, serverTime } from "../helpers/village";
import { villageWeek, voteOpens, weekStart } from "../../packages/game/src/village";

const HOUR = 3_600_000;

const ACCOUNT = testAccount(3);
const KEY = toHex(ACCOUNT.getHdKey().privateKey!);
const OUT = join(__dirname, "..", "..", "..", "qa", "play", new Date().toISOString().slice(0, 10), "21-rabby");
const REG = parseAbi(["function ownerOf(uint256 id) view returns (address)"]);

const shot = (page: Page, name: string) => page.screenshot({ path: join(OUT, `${name}.png`) }).catch(() => {});

const drainPopups = (ctx: Parameters<typeof drain>[0], id: string, label: string, max = 6) =>
  drain(ctx, id, label, shot, max);

test("journey 21: keep a pet on X Layer with a real wallet extension (Rabby), read back from the chain", async ({
  run,
}) => {
  test.skip(!!process.env.LINGXI_PLAY_SITE, "the fork only: a wallet extension pays gas");
  test.setTimeout(900_000);
  mkdirSync(OUT, { recursive: true });
  const fork = await forkOf(run);
  const port = RABBY_GAME_PORT;
  const game = serveWalletGame(run.fork.rpc, run.api, port);
  const profile = join(run.dir, "rabby-profile");
  const { ctx, id } = await launchRabby(profile);
  try {
    await setUpRabby(ctx, id, { key: KEY, addressStart: "0x90F79b", rpc: run.fork.rpc, shot });

    // the game, as a player opens it, and the pet kept with the wallet
    const page = await ctx.newPage();
    for (let i = 0; i < 90; i++) {
      const ok = await page.goto(`http://localhost:${port}/play.html`).then(
        () => true,
        () => false,
      );
      if (ok) break;
      await page.waitForTimeout(1_000);
    }
    await page.locator(".hatch").first().waitFor({ timeout: 120_000 });
    await page.locator("div[data-prerender]").waitFor({ state: "detached" });
    await page.evaluate(() => localStorage.setItem("lingxi.reveal.v1", "1"));
    await page.fill("#pet-name", "Momo");
    await page.click(".hatch-go");
    await page.locator(".stage").waitFor();
    await page.waitForTimeout(1_500);
    for (let i = 0; i < 3 && (await page.locator(".fam-modal").count()); i++) {
      await page.locator(".fam-modal button").last().click();
      await page.waitForTimeout(400);
    }
    await page.locator(".tab[data-hint=tab-me]").click();
    const keep = page.locator(".sheet [data-hint=keep]").first();
    await keep.scrollIntoViewIfNeeded();
    await expect(keep).toContainText("Keep Momo on X Layer");
    await shot(page, "05-keep");
    await keep.click();
    const asked = await drainPopups(ctx, id, "06-keep");
    test.info().annotations.push({ type: "Rabby asked", description: asked.join(" || ") });
    expect(asked.length, "Rabby asked the player").toBeGreaterThan(0);

    // read back from the chain: the pet is kept, owned by the Rabby account
    await page.waitForFunction(
      () =>
        Object.values(
          JSON.parse(localStorage.getItem("lingxi.chain.v2") ?? "{}") as Record<string, { petId?: string } | null>,
        ).some((r) => r && r.petId),
      undefined,
      { timeout: 180_000 },
    );
    const petId = await page.evaluate(
      () =>
        Object.values(
          JSON.parse(localStorage.getItem("lingxi.chain.v2") ?? "{}") as Record<string, { petId?: string } | null>,
        ).find((r) => r && r.petId)!.petId!,
    );
    const owner = await fork.pub.readContract({
      address: fork.d.registry,
      abi: REG,
      functionName: "ownerOf",
      args: [BigInt(petId)],
    });
    expect(owner.toLowerCase(), "owned by the Rabby account").toBe(ACCOUNT.address.toLowerCase());
    await shot(page, "07-kept");

    // row V: a verified vote on the village board, its keeper's signature asked of the wallet. Next Monday a lesson is
    // proposed (the voter key is met); on Saturday the vote is marked verified as the kept pet's keeper
    const no = villageWeek(Date.now()).no + 1;
    serverTime(run, weekStart(no) + 10 * HOUR);
    await onTheGreen(page);
    for (let i = 0; i < 3 && (await page.locator(".fam-modal").count()); i++) {
      await page.locator(".fam-modal button").last().click();
      await page.waitForTimeout(400);
    }
    await openBoard(page);
    await page.getByRole("button", { name: /Propose a lesson for Sprout/ }).click();
    await page.getByRole("button", { name: "Look at it" }).click();
    await page.getByRole("button", { name: "Propose to the village" }).click();
    await expect(page.locator(".village-msg.is-good")).toContainText("Proposed.");
    await page.keyboard.press("Escape");
    serverTime(run, voteOpens(no) + 2 * HOUR);
    await openBoard(page);
    await expect(page.locator(".village-verify input")).toBeChecked();
    await shot(page, "08-village-vote");
    await page.getByRole("button", { name: "Vote for this" }).first().click();
    const signed = await drainPopups(ctx, id, "09-village-sign", 3);
    test.info().annotations.push({ type: "Rabby asked for the vote", description: signed.join(" || ") || "nothing" });
    await expect(page.locator(".village-msg.is-good")).toContainText("marked verified as Momo", { timeout: 60_000 });
    await shot(page, "10-village-voted");
    // read back from the server: one vote, verified, by this pet's keeper
    const v = (await (await fetch(`${run.api}/api/village`)).json()) as {
      proposals: { votes: number; verified: number }[];
    };
    expect(v.proposals[0]).toMatchObject({ votes: 1, verified: 1 });
  } finally {
    await ctx.close().catch(() => {});
    game.kill();
  }
});
