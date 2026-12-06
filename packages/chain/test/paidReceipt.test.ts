/**
 * HB7-4 (W19): a paid call the player sped up in the wallet is followed to its replacement; one cancelled there (or
 * replaced by anything else) is never read as the call's own receipt. Played with Rabby on the fork, a cancelled pass
 * purchase was told as "That didn't go through. Nothing changed", as if X Layer had refused it.
 */
import { describe, expect, it } from "vitest";
import type { PublicClient } from "viem";
import { CancelledInWallet, paidReceipt } from "../src/receipts";

const pubReplacedBy = (reason: "cancelled" | "replaced" | "repriced") =>
  ({
    waitForTransactionReceipt: async (o: { onReplaced?: (r: unknown) => void }) => {
      o.onReplaced?.({ reason, transaction: { hash: "0xbb" }, replacedTransaction: { hash: "0xaa" } });
      return { status: "success", transactionHash: "0xbb", logs: [] };
    },
  }) as unknown as PublicClient;

describe("the receipt of a paid call (HB7-4)", () => {
  it("is the replacement's when the wallet sped the same call up", async () => {
    await expect(paidReceipt(pubReplacedBy("repriced"), "0xaa", "pass")).resolves.toMatchObject({
      transactionHash: "0xbb",
    });
  });

  it("is refused as cancelled in the wallet when the wallet cancelled it or sent something else instead", async () => {
    for (const reason of ["cancelled", "replaced"] as const) {
      const e = await paidReceipt(pubReplacedBy(reason), "0xaa", "pass").catch((x: unknown) => x);
      expect(e).toBeInstanceOf(CancelledInWallet);
      expect(e).toMatchObject({ what: "pass", tx: "0xaa", by: "0xbb" });
    }
  });
});
