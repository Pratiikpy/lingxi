/**
 * Journey 26, the circuit toy (plan 41 row T, BUILD-STATUS 398). In every look: a new pet's Mind tab opens on the toy;
 * each switch is flipped on and off, and every answer the toy marks as X Layer's is asked again here, straight from
 * the suite's fork (the processor's step on the egg's starter circuit), and must equal the brain package's own beat.
 * On the desktop look, played fully: all 48 situations the switches can make; X Layer slow, silent and the device
 * offline; a pet kept on X Layer asked through the registry (replayStep), and the note once it has learned since.
 */
import type { Page } from "@playwright/test";
import { type Address, type Hex, parseAbi } from "viem";
import { STARTERS, encodeSenses, runBeat, stateBits } from "../../packages/brain/src";
import { SWITCHES, packBits, toySenses, unpackBits, type SwitchId } from "../../apps/web/src/play/toy";
import { dismiss, expect, hatch, savedPet, sheet } from "../fixtures";
import { forkOf, reach } from "../helpers/chain";
import { keepOnChain } from "../helpers/browser";
import type { Run } from "../harness/run";
import { inEveryLook, snap, test, type Journey } from "./play";

const J = "26-circuit-toy";
const PROCESSOR = parseAbi(["function step(uint256 id, bytes state, bytes inputs) view returns (bytes, bytes)"]);
const REGISTRY = parseAbi([
  "function replayStep(uint256 petId, uint64 brainState, uint16 inputs) view returns (uint64, uint8)",
]);

type Line = keyof typeof STARTERS;
const saved = async (page: Page) => (await savedPet(page)) as { line: Line; brain: number[] };

/** The switches the toy shows as on, by their order in SWITCHES. */
async function onNow(page: Page): Promise<Set<SwitchId>> {
  const pressed = await page
    .locator(".toy-switch")
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-pressed") === "true"));
  return new Set(SWITCHES.filter((_, i) => pressed[i]).map((s) => s.id));
}

/** Waits for the toy's mark on X Layer's answer to the situation on screen, and returns its text. */
async function settledMark(page: Page): Promise<string> {
  const mark = page.locator(".toy-chain").first();
  await expect(mark).toHaveClass(/is-ok|is-warn/, { timeout: 30_000 });
  return mark.innerText();
}

/** The fork's own answer for this pet's starter circuit in this situation, next to the brain package's. */
async function truthStarter(run: Run, page: Page): Promise<{ chain: number; local: number }> {
  const fork = await forkOf(run);
  const d = fork.d as unknown as { processor: Address; circuits: Record<string, { id: string }> };
  const pet = await saved(page);
  const hour = await page.evaluate(() => new Date().getHours());
  const word = encodeSenses(toySenses(await onNow(page), hour));
  const prog = STARTERS[pet.line];
  const bits = pet.brain.slice(0, stateBits(prog));
  const state = bits.reduce((v, b, i) => v + (b ? 2 ** i : 0), 0);
  const [, out] = (await fork.pub.readContract({
    address: d.processor,
    abi: PROCESSOR,
    functionName: "step",
    args: [BigInt(d.circuits[pet.line]!.id), packBits(state, bits.length), packBits(word, 16)],
  })) as readonly [Hex, Hex];
  return { chain: unpackBits(out), local: runBeat(prog, bits, word).out };
}

async function openToy(j: Journey, look: Parameters<Parameters<typeof inEveryLook>[1]>[0]) {
  const p = await j.player(look);
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");
  await sheet(p.page, "mind");
  await expect(p.page.locator(".mind-toy .toy"), "a new pet's Mind tab opens on the toy").toBeVisible();
  return p;
}

inEveryLook("journey 26: flip its senses and see X Layer agree", (look) => async ({ run, player }) => {
  const p = await openToy({ run, player }, look);
  const { page } = p;
  expect(await settledMark(page)).toContain(p.t("X Layer agrees", "X Layer 的回答一样"));
  await snap(p, J, "first-answer");
  // each switch flipped once, from however it starts ("You are here" starts on, so it goes off)
  for (const [i, sw] of SWITCHES.entries()) {
    const button = page.locator(".toy-switch").nth(i);
    const was = (await button.getAttribute("aria-pressed")) === "true";
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", String(!was));
    const text = await settledMark(page);
    expect(text, `${sw.id} flipped: X Layer agrees`).toContain(p.t("X Layer agrees", "X Layer 的回答一样"));
    const t = await truthStarter(run, page);
    expect(t.chain, `${sw.id} flipped: the fork's processor equals the brain`).toBe(t.local);
    if (i === 0 || i === 4) await snap(p, J, `${sw.id}-flipped`);
  }
  // "You are here" back on: every switch that can be is on (a friend near was turned off by something scary)
  await page.locator(".toy-switch").nth(5).click();
  await expect(page.locator('.toy-switch[aria-pressed="true"]')).toHaveCount(5);
  expect(await settledMark(page)).toContain(p.t("X Layer agrees", "X Layer 的回答一样"));
  await snap(p, J, "all-on", true);
});

test("journey 26: all 48 situations the switches make, each asked of X Layer (desktop-light-en)", async ({
  run,
  player,
}) => {
  test.setTimeout(900_000);
  const look = { size: "desktop", scheme: "light", lang: "en" } as const;
  const p = await openToy({ run, player }, look);
  const { page } = p;
  const ids = SWITCHES.map((s) => s.id);
  let checked = 0;
  for (let m = 0; m < 1 << ids.length; m++) {
    const want = new Set(ids.filter((_, i) => m & (1 << i)));
    if (want.has("friend") && want.has("scary")) continue;
    for (const [i, id] of ids.entries())
      if ((await onNow(page)).has(id) !== want.has(id)) await page.locator(".toy-switch").nth(i).click();
    expect([...(await onNow(page))].sort()).toEqual([...want].sort());
    expect(await settledMark(page), `situation ${[...want].join("+") || "calm"}`).toContain("X Layer agrees");
    const t = await truthStarter(run, page);
    expect(t.chain, `situation ${[...want].join("+") || "calm"}`).toBe(t.local);
    checked++;
  }
  expect(checked).toBe(48);
  test.info().annotations.push({ type: "situations", description: `${checked} asked of the fork, all equal` });
});

test("journey 26: X Layer slow, silent, and the device offline (desktop-light-en)", async ({ run, player }) => {
  const look = { size: "desktop", scheme: "light", lang: "en" } as const;
  const p = await openToy({ run, player }, look);
  const { page } = p;
  await settledMark(page);
  // slow: every read of the fork held until released
  let release: () => void = () => undefined;
  const held = new Promise<void>((r) => (release = r));
  await page.route(run.fork.rpc + "**", async (route) => {
    await held;
    await route.continue().catch(() => undefined);
  });
  await page.locator(".toy-switch").nth(0).click();
  await expect(page.locator(".toy-chain")).toContainText("Asking X Layer");
  await expect(page.locator(".toy-chain")).toContainText("X Layer is slow; still asking", { timeout: 15_000 });
  await snap(p, J, "slow");
  release();
  await page.unroute(run.fork.rpc + "**");
  expect(await settledMark(page)).toContain("X Layer agrees");
  // silent: every read refused
  await page.route(run.fork.rpc + "**", (route) => route.abort());
  await page.locator(".toy-switch").nth(1).click();
  await expect(page.locator(".toy-chain")).toContainText("X Layer did not answer", { timeout: 60_000 });
  await snap(p, J, "down");
  await page.unroute(run.fork.rpc + "**");
  // the refused requests are this test's doing; nothing else may have failed
  p.errors.splice(0, p.errors.length, ...p.errors.filter((e) => !/Failed to load resource: net::ERR_FAILED/.test(e)));
  await page.locator(".toy-chain button").click();
  await expect(page.locator(".toy-chain").first(), "the tap shows it is asking at once").toContainText(
    "Asking X Layer",
  );
  expect(await settledMark(page), "asked again, and answered").toContain("X Layer agrees");
  // offline: nothing asked
  await p.ctx.setOffline(true);
  await page.locator(".toy-switch").nth(2).click();
  await expect(page.locator(".toy-chain")).toContainText("You are offline");
  await snap(p, J, "offline");
  await p.ctx.setOffline(false);
  expect(await settledMark(page)).toContain("X Layer agrees");
  // going offline is this test's doing too; nothing else may have failed
  p.errors.splice(
    0,
    p.errors.length,
    ...p.errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource: net::ERR_FAILED/.test(e)),
  );
});

test("journey 26: a pet kept on X Layer is asked as itself, and after a lesson says its saved brain is older (desktop-light-en)", async ({
  run,
  player,
}) => {
  test.setTimeout(600_000);
  const look = { size: "desktop", scheme: "light", lang: "en" } as const;
  const p = await player(look);
  await hatch(p, "Momo");
  const { page } = p;
  await sheet(page, "me");
  const petId = await keepOnChain(p, run);
  await dismiss(page);
  await sheet(page, "mind");
  const text = await settledMark(page);
  expect(text, "asked as the kept pet").toContain(`pet #${petId}'s brain`);
  expect(text).toContain("X Layer agrees");
  // the registry's own answer, from the fork, equals the brain package's
  const fork = await forkOf(run);
  const pet = await saved(page);
  const hour = await page.evaluate(() => new Date().getHours());
  const word = encodeSenses(toySenses(await onNow(page), hour));
  const bits = pet.brain;
  const [, out] = (await fork.pub.readContract({
    address: fork.d.registry,
    abi: REGISTRY,
    functionName: "replayStep",
    args: [BigInt(petId), BigInt(bits.reduce((v, b, i) => v + (b ? 2 ** i : 0), 0)), word],
  })) as readonly [bigint, number];
  expect(Number(out)).toBe(runBeat(STARTERS[pet.line], bits.slice(0, stateBits(STARTERS[pet.line])), word).out);
  await snap(p, J, "kept");
  // a lesson taught after the save: the toy says the saved brain is older and asks nothing
  await page.locator(".levels .level-head[data-hint=teach]").first().click();
  await page.locator(".proposal button[data-hint=teach]").click();
  await page.waitForTimeout(800);
  await dismiss(page);
  await sheet(page, "mind");
  await expect(page.locator(".toy-chain").first()).toContainText("It has learned since");
  await snap(p, J, "stale");
});

test("journey 26: W13, a kept pet taught a lesson and taped out again through the server's relay: X Layer answers with the taught rule in every situation (desktop-light-en)", async ({
  run,
  player,
}) => {
  // Half B batch 4, row W13: the relay is the suite's own server on the fork, paying with a fork account; nothing real
  test.setTimeout(900_000);
  const look = { size: "desktop", scheme: "light", lang: "en" } as const;
  const p = await player(look);
  await hatch(p, "Momo");
  const { page } = p;
  await sheet(page, "me");
  const petId = await keepOnChain(p, run);
  await dismiss(page);
  await sheet(page, "mind");
  await page.locator(".levels .level-head[data-hint=teach]").first().click();
  await page.locator(".proposal button[data-hint=teach]").click();
  await page.waitForTimeout(800);
  await dismiss(page);
  await sheet(page, "mind");
  await expect(page.locator(".toy-chain").first()).toContainText("It has learned since");
  // the new mind put on chain, as a player does it from the Pet page (the server's relay tapes it out)
  await sheet(page, "me");
  const brainsNow = () =>
    page.evaluate(
      () =>
        Object.values(
          JSON.parse(localStorage.getItem("lingxi.chain.v2") ?? "{}") as Record<
            string,
            { brains?: Record<string, string>; brainKey?: string }
          >,
        ).map((r) => `${Object.keys(r?.brains ?? {}).length}:${r?.brainKey ?? ""}`)[0] ?? "",
    );
  const before = await brainsNow();
  const update = await reach(page, "button:has-text('Put its new mind on chain')");
  await update.click();
  // the record's brain key changes once the relay's tape-out is on chain and the pet is moved onto it
  await expect.poll(brainsNow, { timeout: 420_000 }).not.toBe(before);
  await page.waitForTimeout(3_000);
  await snap(p, J, "w13-retaped");
  await dismiss(page);
  await sheet(page, "mind");
  const fork = await forkOf(run);
  const pet = await saved(page);
  const ids = SWITCHES.map((s) => s.id);
  let asked = 0;
  let changed = 0;
  for (let m = 0; m < 1 << ids.length; m++) {
    const want = new Set(ids.filter((_, i) => m & (1 << i)));
    if (want.has("friend") && want.has("scary")) continue;
    for (const [i, id] of ids.entries())
      if ((await onNow(page)).has(id) !== want.has(id)) await page.locator(".toy-switch").nth(i).click();
    const mark = await settledMark(page);
    expect(mark, `situation ${[...want].join("+") || "calm"}: asked as the kept pet`).toContain(
      `pet #${petId}'s brain`,
    );
    expect(mark, `situation ${[...want].join("+") || "calm"}`).toContain("X Layer agrees");
    const hour = await page.evaluate(() => new Date().getHours());
    const word = encodeSenses(toySenses(await onNow(page), hour));
    const bits = pet.brain;
    const [, out] = (await fork.pub.readContract({
      address: fork.d.registry,
      abi: REGISTRY,
      functionName: "replayStep",
      args: [BigInt(petId), BigInt(bits.reduce((v, b, i) => v + (b ? 2 ** i : 0), 0)), word],
    })) as readonly [bigint, number];
    const starter = runBeat(STARTERS[pet.line], bits.slice(0, stateBits(STARTERS[pet.line])), word).out;
    if (Number(out) !== starter) changed++;
    asked++;
  }
  expect(asked).toBe(48);
  test.info().annotations.push({
    type: "W13",
    description: `48 situations asked of the retaped pet #${petId}: X Layer agreed with the page in all; ${changed} answer differently from the starter (the taught rule)`,
  });
  expect(
    changed,
    "the chain's brain carries the lesson: some situation is answered differently from the starter",
  ).toBeGreaterThan(0);
});
