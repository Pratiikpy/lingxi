/**
 * Journey 27, the village pet (plan 41 row V, BUILD-STATUS 399). On the desktop look, a whole week played on the fork
 * by three players, each in a game of their own, the server's village clock moved from Monday to the close:
 *
 *   Monday     each player reaches the clearing, comes by (counted), feeds and pets Sprout once (a second time is
 *              refused), opens the board (its voter key is met); A and B each propose a lesson; A's copy of B's is
 *              refused as a duplicate; a proposal with the board's two a week used is not offered;
 *   Saturday   A keeps its pet on X Layer and votes for B's lesson, marked verified by its keeper; B and C vote; a
 *              replayed, a forged and a doubled vote are each refused by the server; the counts on screen are the
 *              server's;
 *   Sunday     after 20:00 Beijing time the close runs on its own: the brain taped out from the village signer on the
 *              fork, its netlist read back, VillageBook records the week with the tally's SHA-256; the recount script
 *              checks every week from the fork; the board shows what Sprout learned, its circuit, and the toy agrees
 *              with X Layer on it; the proof page checks the week in the browser; the diary says what was done.
 *
 * In every other look the clearing, Sprout and the board are played and looked at in whatever phase the server is in.
 */
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { signVillage } from "../../packages/chain/src/villageAuth";
import { villageWeek, voteOpens, weekClose, weekStart } from "../../packages/game/src/village";
import { dismiss, expect, hatch, sheet } from "../fixtures";
import { keepOnChain } from "../helpers/browser";
import { forkOf } from "../helpers/chain";
import { onTheGreen, openBoard, serverTime } from "../helpers/village";
import type { Run } from "../harness/run";
import { inEveryLook, snap, test } from "./play";

const J = "27-village";
const HOUR = 3_600_000;
const BOOK = parseAbi([
  "function count() view returns (uint256)",
  "function weekAt(uint256 i) view returns ((uint64 week, uint64 recordedAt, address processor, uint256 circuitId, bytes32 tally))",
]);
const ROOT = join(__dirname, "..", "..");

const villageOf = async (run: Run, voter?: string) =>
  (await (await fetch(`${run.api}/api/village${voter ? `?voter=${voter}` : ""}`)).json()) as {
    week: number;
    phase: string;
    today: { came: number; fed: number; petted: number };
    proposals: { id: string; votes: number; verified: number }[];
    lessons: unknown[];
    circuitId: string | null;
    me?: { cared: string[]; proposed: string[]; voted: { proposal: string; verified: boolean } | null };
  };
const voterOf = (page: Page) =>
  page.evaluate(async () => {
    const raw = localStorage.getItem("lingxi.village.v1");
    return raw ? (JSON.parse(raw) as { key: string }).key : null;
  });

async function closeSheet(page: Page) {
  await page.keyboard.press("Escape");
  await expect(page.locator(".village")).toHaveCount(0);
}

inEveryLook("journey 27: the village green, Sprout and the board", (look) => async ({ player }) => {
  const p = await player(look);
  const { page } = p;
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");
  await onTheGreen(page, dismiss);
  // Sprout stands on the green, and coming by is counted once
  await expect(page.getByRole("button", { name: p.t("Feed Sprout", "喂小苗") })).toBeVisible({ timeout: 30_000 });
  await snap(p, J, "green");
  await page.getByRole("button", { name: p.t("Pet Sprout", "摸摸小苗") }).click();
  await expect(page.getByRole("button", { name: p.t("Pet Sprout", "摸摸小苗") })).toHaveCount(0);
  await openBoard(page);
  await snap(p, J, "board", true);
  await closeSheet(page);
});

test("journey 27: a whole village week on the fork, from proposals to the close and the proof", async ({
  run,
  player,
}) => {
  test.setTimeout(1_800_000);
  const look = { size: "desktop", scheme: "light", lang: "en" } as const;
  // next week, so this run's earlier looks never share its day or its keys' limits
  // the week after next: journey 21 plays next week, and two journeys in one run never share a week
  const no = villageWeek(Date.now()).no + 2;
  serverTime(run, weekStart(no) + 10 * HOUR);

  // what the town had done that day before these three came (another journey of the run may have come by)
  const before = (await villageOf(run)).today;
  // ── Monday: three players reach the green and come by ──
  const players = [];
  for (const [i, name] of ["Momo", "Bean", "Kiki"].entries()) {
    const p = await player({ ...look, wallet: i });
    await hatch(p, name);
    await onTheGreen(p.page, dismiss);
    await expect(p.page.getByRole("button", { name: "Feed Sprout" })).toBeVisible({ timeout: 30_000 });
    players.push(p);
  }
  const [a, b, c] = players as [(typeof players)[number], (typeof players)[number], (typeof players)[number]];
  // feeding and petting once each; the buttons leave once done, and the server counts each key once
  for (const p of players) {
    await p.page.getByRole("button", { name: "Feed Sprout" }).click();
    await expect(p.page.getByRole("button", { name: "Feed Sprout" })).toHaveCount(0);
  }
  await a.page.getByRole("button", { name: "Pet Sprout" }).click();
  await expect
    .poll(async () => (await villageOf(run)).today, { timeout: 30_000 })
    .toEqual({ came: before.came + 3, fed: before.fed + 3, petted: before.petted + 1 });
  await snap(a, J, "fed");

  // the board: each voter key is met on its first look
  for (const p of players) {
    await openBoard(p.page);
    await expect(p.page.locator(".village-phase")).toContainText("Proposals close in");
  }
  const keys = await Promise.all(players.map((p) => voterOf(p.page)));
  expect(keys.every(Boolean), "each player has a voter key").toBe(true);
  const voters = keys.map((k) => privateKeyToAccount(k as `0x${string}`));
  await expect.poll(async () => (await villageOf(run, voters[0]!.address)).me?.cared).toContain("visit");

  // A proposes the builder's first lesson as it stands; B the same with "eat" instead
  await a.page.getByRole("button", { name: /Propose a lesson for Sprout \(2 left this week\)/ }).click();
  await a.page.getByRole("button", { name: "Look at it" }).click();
  await snap(a, J, "draft");
  await a.page.getByRole("button", { name: "Propose to the village" }).click();
  await expect(a.page.locator(".village-msg.is-good")).toContainText("Proposed. Voting opens on Saturday.");
  await b.page.getByRole("button", { name: /Propose a lesson for Sprout/ }).click();
  await b.page.locator(".builder .vals").nth(-2).getByRole("button", { name: "eat" }).click();
  await b.page.getByRole("button", { name: "Look at it" }).click();
  await b.page.getByRole("button", { name: "Propose to the village" }).click();
  await expect(b.page.locator(".village-msg.is-good")).toBeVisible();
  // A copies B's lesson: refused in words, and nothing is added
  await a.page.getByRole("button", { name: /Propose a lesson for Sprout \(1 left this week\)/ }).click();
  await a.page.locator(".builder .vals").nth(-2).getByRole("button", { name: "eat" }).click();
  await a.page.getByRole("button", { name: "Look at it" }).click();
  await a.page.getByRole("button", { name: "Propose to the village" }).click();
  await expect(a.page.locator(".village-msg")).toContainText(
    "Sprout already knows that, or someone proposed it this week",
  );
  await snap(a, J, "duplicate");
  expect((await villageOf(run)).proposals).toHaveLength(2);
  for (const p of players) await closeSheet(p.page);

  // ── Saturday: A keeps its pet on X Layer, then everyone votes ──
  serverTime(run, voteOpens(no) + 2 * HOUR);
  await sheet(a.page, "me");
  const petId = await keepOnChain(a, run);
  await a.page.keyboard.press("Escape");
  const view = await villageOf(run);
  const [first, second] = view.proposals; // A's, then B's
  const captured: string[] = [];
  a.page.on("request", (r) => {
    if (r.url().endsWith("/api/village/vote")) captured.push(r.postData() ?? "");
  });
  await openBoard(a.page);
  await expect(a.page.locator(".village-phase")).toContainText("Voting closes in");
  await expect(a.page.locator(".village-verify input")).toBeChecked();
  await snap(a, J, "vote-verified");
  await a.page
    .locator(".village-list li")
    .filter({ hasText: "then eat" })
    .getByRole("button", { name: "Vote for this" })
    .click();
  await expect(a.page.locator(".village-msg.is-good")).toContainText("marked verified as Momo");
  for (const [p, target] of [
    [b, "then eat"],
    [c, "then play"],
  ] as const) {
    await openBoard(p.page);
    await p.page
      .locator(".village-list li")
      .filter({ hasText: target })
      .getByRole("button", { name: "Vote for this" })
      .click();
    await expect(p.page.locator(".village-msg.is-good")).toContainText("Voted. Thank you.");
  }
  const counted = await villageOf(run);
  expect(counted.proposals.find((x) => x.id === second!.id)).toMatchObject({ votes: 2, verified: 1 });
  expect(counted.proposals.find((x) => x.id === first!.id)).toMatchObject({ votes: 1, verified: 0 });
  // the open board reads the counts again on its own
  await expect(a.page.locator(".village-list li.is-mine")).toContainText("2 votes, 1 verified", { timeout: 45_000 });
  await snap(a, J, "counted", true);

  // hostile: the captured vote sent again, the same vote with its choice changed, and a second vote from A's key
  const post = (body: string) =>
    fetch(`${run.api}/api/village/vote`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    }).then((r) => r.json());
  expect(captured).toHaveLength(1);
  expect(await post(captured[0]!)).toMatchObject({ ok: false, reason: "replayed" });
  const forged = JSON.parse(captured[0]!) as { payload: string };
  forged.payload = JSON.stringify({ ...(JSON.parse(forged.payload) as object), proposal: first!.id });
  expect(await post(JSON.stringify(forged))).toMatchObject({ ok: false, reason: "badSignature" });
  const again = await signVillage(voters[0]!, "vote", no, { proposal: first!.id }, voteOpens(no) + 2 * HOUR + 60_000);
  expect(await post(JSON.stringify(again))).toMatchObject({ ok: false, reason: "voted" });
  expect(
    (await villageOf(run)).proposals.reduce((n, x) => n + x.votes, 0),
    "nothing hostile was counted",
  ).toBe(3);

  // ── Sunday after 20:00 Beijing time: the close runs on its own ──
  serverTime(run, weekClose(no) + 30 * 60_000);
  type Week = { week: number; recordTx: string | null; circuitId: string | null; sha: string; tapeTx: string };
  const weekOf = async () =>
    ((await (await fetch(`${run.api}/api/village/history`)).json()) as { weeks: Week[] }).weeks.find(
      (w) => w.week === no,
    );
  await expect
    .poll(async () => (await weekOf())?.recordTx ?? null, { timeout: 600_000, intervals: [2_000] })
    .toMatch(/^0x/);
  const history = (await weekOf())!;
  // VillageBook on the fork has the week, with the tally's hash; the tape-out came from the village signer
  const fork = await forkOf(run);
  // the book holds every week closed in this run (journey 21's too): this week is its latest
  const count = await fork.pub.readContract({ address: run.village.book, abi: BOOK, functionName: "count" });
  expect(count).toBeGreaterThanOrEqual(1n);
  const rec = await fork.pub.readContract({
    address: run.village.book,
    abi: BOOK,
    functionName: "weekAt",
    args: [count - 1n],
  });
  expect(rec).toMatchObject({ week: BigInt(no), circuitId: BigInt(history.circuitId!), tally: history.sha });
  const tapeReceipt = await fork.pub.getTransactionReceipt({ hash: history.tapeTx as `0x${string}` });
  expect(tapeReceipt.from.toLowerCase(), "taped out by the village signer").toBe(run.village.signer.toLowerCase());
  // the recount script, as a stranger runs it, checks every week from the fork
  const recount = spawnSync(
    process.execPath,
    [
      join(ROOT, "node_modules/tsx/dist/cli.mjs"),
      "scripts/village-recount.mts",
      "--deployment",
      join(run.dir, "deployment.json"),
      "--rpc",
      run.fork.rpc,
      "--api",
      run.api,
    ],
    { cwd: ROOT, encoding: "utf8" },
  );
  expect(recount.stdout, recount.stderr).toContain("every week checks");
  expect(recount.status).toBe(0);

  // the board shows what Sprout learned, and the toy asks X Layer about its new circuit
  await a.page.reload();
  await a.page.locator(".stage").waitFor({ timeout: 60_000 });
  await dismiss(a.page);
  await openBoard(a.page);
  // Sprout knows this week's winner (and any week closed before it in this run, as journey 21's)
  const known = (await villageOf(run)).lessons.length;
  expect(known).toBeGreaterThanOrEqual(1);
  await expect(a.page.locator(".village")).toContainText(`Sprout knows ${known} of 24 lessons`);
  await expect(a.page.locator(".village-proofs").first()).toContainText(`circuit #${history.circuitId}`);
  await expect(a.page.locator(".village .toy-chain").first()).toContainText("X Layer agrees", { timeout: 60_000 });
  await snap(a, J, "learned", true);
  await closeSheet(a.page);

  // the proof page checks the week in the browser
  await a.page.goto(`${a.web}/verify.html#village`);
  // the link lands on the village section, and keeps its address once the pet's card has loaded above it
  await expect(a.page.locator("#village")).toBeInViewport({ timeout: 30_000 });
  await a.page.waitForTimeout(2_000);
  expect(new URL(a.page.url()).hash).toBe("#village");
  await expect(a.page.locator("#village")).toBeInViewport();
  await a.page.getByRole("button", { name: "Check every week" }).click();
  await expect(a.page.locator("#village .v-ok").filter({ hasText: `circuit #${history.circuitId}` })).toContainText(
    `tally checks · circuit #${history.circuitId} is this brain`,
    { timeout: 120_000 },
  );
  await snap(a, J, "proof", true);
  // a reader who scrolls on reaches every section below drawn, the contracts' source last (H12)
  await a.page.locator("#contracts").scrollIntoViewIfNeeded();
  await expect(a.page.locator("#contracts")).toContainText("Contracts and their source");
  await expect(a.page.locator("#contracts tbody tr").first()).toBeVisible();
  await snap(a, J, "proof-contracts");
  expect(petId).toMatch(/^\d+$/);
});

test("journey 27: the board and Sprout when the server is down, slow, or the device is offline", async ({ player }) => {
  const look = { size: "desktop", scheme: "dark", lang: "en" } as const;
  const p = await player(look);
  const { page } = p;
  await hatch(p, "Momo");
  await onTheGreen(page, dismiss);
  await expect(page.getByRole("button", { name: "Feed Sprout" })).toBeVisible({ timeout: 30_000 });
  // the server down: the board says it could not be read, and Try again reads it once the server is back
  await page.route("**/api/village**", (r) => r.abort("connectionrefused"));
  await page.getByRole("button", { name: "Village board" }).click();
  await expect(page.locator(".village-note[role=alert]")).toContainText("The board could not be read.");
  await snap(p, J, "state-down");
  await page.unroute("**/api/village**");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".village-week")).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  // slow: the board says it is reading meanwhile, then shows the week
  await page.route("**/api/village**", async (r) => {
    await new Promise((x) => setTimeout(x, 4_000));
    await r.continue();
  });
  await page.getByRole("button", { name: "Village board" }).click();
  await expect(page.locator(".village-note")).toContainText("Reading the board");
  await snap(p, J, "state-slow");
  await expect(page.locator(".village-week")).toBeVisible({ timeout: 30_000 });
  await page.unroute("**/api/village**");
  await page.keyboard.press("Escape");
  // offline: feeding Sprout says the server could not be reached, and nothing is counted
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Feed Sprout" }).click();
  await expect(page.locator(".world-toast").filter({ hasText: "could not be reached" }).first()).toBeVisible();
  await snap(p, J, "state-offline");
  await page.context().setOffline(false);
  await expect(page.getByRole("button", { name: "Feed Sprout" }), "not fed while offline").toBeVisible();
  // the browser reports each request this test refused or cut off; those, and only those, are expected
  const made = /ERR_CONNECTION_REFUSED|ERR_INTERNET_DISCONNECTED|WebSocket connection .* failed/;
  expect(p.errors.filter((e) => made.test(e)).length, "the refused and offline requests were reported").toBeGreaterThan(
    0,
  );
  p.errors.splice(0, p.errors.length, ...p.errors.filter((e) => !made.test(e)));
});
