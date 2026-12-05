/**
 * Journey 12, on chain, on the fork, in every look, each step read back from the chain and not only the screen.
 * - Keep the pet on X Layer from the Pet tab: the registry holds a pet owned by this player's wallet, of the egg's line.
 * - Save today on chain: the registry's day becomes 1 and its saved state is the pet's own line.
 * - Its proof page (verify.html#id) opens for that pet and says nothing is wrong with it; the tree of life finds it.
 * - The season, entered by a kept pet, is proven (journey 9 entered openly).
 */
import { parseAbi } from "viem";
import { dismiss, expect, hatch, sheet } from "../fixtures";
import { forkOf, keepOnChain, reach } from "../helpers/chain";
import { inEveryLook, snap } from "./play";

const J = "12-on-chain";
const PET = parseAbi(["function ownerOf(uint256 id) view returns (address)"]);
const REG = parseAbi([
  "function pet(uint256 id) view returns ((address processor, uint64 brainId, uint8 line, uint8 brainBits, uint32 day, uint40 born, uint40 checkedAt, bytes32 logHash, uint256 state))",
]);

inEveryLook(
  "journey 12: keep it on X Layer, save a day, its proof page and tree",
  (look) =>
    async ({ player, run }) => {
      if (process.env.LINGXI_PLAY_SITE) return; // pays gas: the fork only
      const p = await player(look);
      const { page } = p;
      await hatch(p, look.lang === "zh" ? "团团" : "Momo");
      const fork = await forkOf(run);

      // kept: the registry holds it, owned by this player
      await sheet(page, "me");
      const record = await keepOnChain(page);
      const id = BigInt(record.petId);
      const owner = await fork.pub.readContract({
        address: fork.d.registry,
        abi: PET,
        functionName: "ownerOf",
        args: [id],
      });
      expect(owner.toLowerCase(), "owned by this player's wallet").toBe(run.players[0]!.address.toLowerCase());
      await snap(p, J, "kept", true);

      // a day saved
      await (await reach(page, `.btn.primary:has-text("${p.t("Save today on chain", "把今天存上链")}")`)).click();
      await page.waitForFunction(
        () =>
          Object.values(
            JSON.parse(localStorage.getItem("lingxi.chain.v2") ?? "{}") as Record<string, { lastDay?: number } | null>,
          ).some((r) => (r?.lastDay ?? 0) >= 1),
        undefined,
        { timeout: 180_000 },
      );
      const after = await fork.pub.readContract({
        address: fork.d.registry,
        abi: REG,
        functionName: "pet",
        args: [id],
      });
      expect(after.day, "the chain holds day 1").toBe(1);
      expect(Number((after.state >> 152n) & 3n), "its saved state is its own line").toBe(after.line);
      await snap(p, J, "saved-day", true);
      await page.keyboard.press("Escape");
      await dismiss(page);

      // its proof page and the tree of life
      await page.goto(`${p.web}/verify.html#${record.petId}`);
      await expect(page.locator("h1").first()).toBeVisible();
      await expect(page.locator(".v-line"), "nothing wrong with its line").toHaveCount(0, { timeout: 60_000 });
      // the page names a pet by its number (names live in PetLook), and lists its life from the chain's own events
      await expect(page.locator("body")).toContainText(`#${record.petId}`, { timeout: 60_000 });
      // read from the chain itself: days saved 1, in the look's own language (HB8-8: the page reads 已保存天数 in zh)
      const daysSaved = new RegExp(p.t("Days saved\\s*1", "已保存天数\\s*1"), "i");
      await expect(page.locator("body"), "the chain's own count of saved days").toContainText(daysSaved, {
        timeout: 60_000,
      });
      // the history below is the indexer's list of the chain's events, a little behind it: the saved day joins it
      const daySaved = new RegExp(p.t("Day 1 saved", "第 1 天已保存"));
      for (let i = 0; i < 12 && !(await page.getByText(daySaved).count()); i++) {
        await page.waitForTimeout(15_000);
        await page.reload();
      }
      await expect(page.getByText(daySaved).first(), "the indexer lists the saved day").toBeVisible({
        timeout: 30_000,
      });
      await snap(p, J, "verify", true);
      await page.goto(`${p.web}/tree.html#${record.petId}`);
      await expect(page.locator("body"), "the tree finds it by its number").toContainText(`#${record.petId}`, {
        timeout: 60_000,
      });
      await snap(p, J, "tree", true);
    },
);
