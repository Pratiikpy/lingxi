/**
 * Journey 28, the miner's lamp (plan 41 row M, BUILD-STATUS 400). The suite's server indexes FabX's real PoD claims
 * from X Layer; a returning player whose holder panel read a real miner's wallet sees that wallet's lifetime FAB and
 * glow, the figure the same as the index's and as the chain's own claims, takes the lamp, puts it on and sees it drawn
 * on the pet; the suite's own test wallet, which has never mined, is told how the lamp is earned and offered nothing.
 * Desktop played fully; every look as a visual pass.
 */
import type { Page } from "@playwright/test";
import { dismiss, expect, hatch, sheet } from "../fixtures";
import { reach } from "../helpers/browser";
import { inEveryLook, snap, test } from "./play";

const J = "28-lamp";
/** Two real FabX miners on X Layer (2026-12-02): the top one (level 4) and one at level 2, who had claimed 44.21 FAB in
 * 24 claims by the fork's block (76,250,000, less the 20 confirmations the index leaves), read from X Layer's logs. */
const TOP = "0x19dcb67c93be44c822fb1c317a6aa069966186f6";
const SOME = "0x49d9153744ce0b781494d17c99cb98db9f90ceeb";

/** A returning player whose holder panel last read `wallet` (the game keeps that reading, as it does for any player). */
async function heldWallet(page: Page, wallet: string) {
  await page.evaluate((w) => {
    localStorage.setItem(
      "lingxi.holdings.v1",
      JSON.stringify({
        held: { wallet: w, rig: false, bem: false, fab: true, test1: false, at: Date.now() },
        skinOn: false,
      }),
    );
  }, wallet);
  await page.reload();
  await page.locator(".stage").waitFor({ timeout: 60_000 });
  await dismiss(page);
}

async function lampOf(api: string, wallet: string) {
  return (await (await fetch(`${api}/api/lamp/${wallet}`)).json()) as {
    fab: string;
    level: number;
    claims: number;
    caughtUp: boolean;
  };
}

inEveryLook("journey 28: the miner's lamp in the Pet tab", (look) => async ({ run, player }) => {
  const p = await player(look);
  const { page } = p;
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");
  // the index has caught up with X Layer before the panel is read
  await expect
    .poll(async () => (await lampOf(run.api, TOP)).caughtUp, { timeout: 300_000, intervals: [5_000] })
    .toBe(true);
  await heldWallet(page, TOP);
  await sheet(page, "me");
  const card = await reach(page, ".miner-lamp");
  const truth = await lampOf(run.api, TOP);
  expect(truth.level).toBe(4);
  await expect(card).toContainText(look.lang === "zh" ? `已挖 ${truth.fab} FAB` : `${truth.fab} FAB mined`);
  await snap(p, J, "card");
});

test("journey 28: a real miner takes the lamp and wears it; a wallet that never mined is told how", async ({
  run,
  player,
}) => {
  test.setTimeout(900_000);
  const look = { size: "desktop", scheme: "light", lang: "en" } as const;
  await expect
    .poll(async () => (await lampOf(run.api, SOME)).caughtUp, { timeout: 300_000, intervals: [5_000] })
    .toBe(true);
  const truth = await lampOf(run.api, SOME);
  expect(truth).toMatchObject({ level: 2, fab: "44.21", claims: 24 });

  const p = await player(look);
  const { page } = p;
  await hatch(p, "Momo");
  await heldWallet(page, SOME);
  await sheet(page, "me");
  const card = await reach(page, ".miner-lamp");
  await expect(card).toContainText("44.21 FAB mined: a steady glow");
  await expect(card).toContainText(`${truth.claims} claim`);
  await expect(card.locator(".miner-lamp-source a").first()).toHaveAttribute(
    "href",
    /oklink\.com\/xlayer\/tx\/0x[0-9a-f]{64}/,
  );
  await card.getByRole("button", { name: "Take the lamp" }).click();
  await card.getByRole("button", { name: "Put it on Momo" }).click();
  await expect(card).toContainText("Momo is wearing it.");
  await snap(p, J, "worn");
  // the pet wears it: the saved outfit says so, and the room draws it
  const worn = await page.evaluate(() => {
    const w = JSON.parse(localStorage.getItem("lingxi.world.v1")!) as {
      wardrobe?: { worn: Record<string, { head?: string }> };
    };
    return Object.values(w.wardrobe?.worn ?? {}).map((o) => o.head);
  });
  expect(worn).toContain("lamp");
  await page.keyboard.press("Escape");
  await snap(p, J, "on-the-pet");

  // the suite's own test wallet has never mined
  const fresh = await player({ ...look, wallet: 1 });
  await hatch(fresh, "Bean");
  await heldWallet(fresh.page, run.players[1]!.address);
  await sheet(fresh.page, "me");
  const none = await reach(fresh.page, ".miner-lamp");
  await expect(none).toContainText("This wallet has not mined FAB yet");
  await expect(none.getByRole("button", { name: "Take the lamp" })).toHaveCount(0);
  await snap(fresh, J, "never-mined");
});
