/**
 * HB7-4 (W19): a paid call the player sped up in the wallet is followed to its replacement; one cancelled there (or
 * replaced by anything else) is never read as the call's own receipt. Played with Rabby on the fork, a cancelled pass
 * purchase was told as "That didn't go through. Nothing changed", as if X Layer had refused it.
 */
import { describe, expect, it } from "vitest";
import {
  BlockNotFoundError,
  type PublicClient,
  TransactionReceiptNotFoundError,
  WaitForTransactionReceiptTimeoutError,
} from "viem";
import { CancelledInWallet, StillPending, paidReceipt } from "../src/receipts";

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

const mined = { status: "success", transactionHash: "0xaa", logs: [] };

/** A node whose waits fail as listed, one per look, and whose straight read of the receipt answers `direct`. */
const pubWith = (looks: Array<Error | typeof mined>, direct: typeof mined | null) => {
  const seen = { looks: 0 };
  const pub = {
    waitForTransactionReceipt: async () => {
      const next = looks[Math.min(seen.looks++, looks.length - 1)];
      if (next instanceof Error) throw next;
      return next;
    },
    getTransactionReceipt: async () => {
      if (!direct) throw new TransactionReceiptNotFoundError({ hash: "0xaa" });
      return direct;
    },
  } as unknown as PublicClient;
  return { pub, seen };
};
const quick = { waitMs: 200, lookMs: 20, pauseMs: 1 };

describe("a paid call sent but slow to confirm (HB8-18)", () => {
  // the fork, 2 of 7 setups: the purchase was mined in the block viem's watcher dropped while it checked for a
  // replacement, no block came after it, the wait timed out, and the card said nothing changed
  it("is its mined receipt when a look times out, read straight from the node", async () => {
    const { pub } = pubWith([new WaitForTransactionReceiptTimeoutError({ hash: "0xaa" })], mined);
    await expect(paidReceipt(pub, "0xaa", "purchase", quick)).resolves.toMatchObject({ transactionHash: "0xaa" });
  });

  it("is looked at again when a node fails to answer, and is its receipt once one comes", async () => {
    const { pub, seen } = pubWith([new BlockNotFoundError({ blockNumber: 7n }), mined], null);
    await expect(paidReceipt(pub, "0xaa", "purchase", quick)).resolves.toMatchObject({ transactionHash: "0xaa" });
    expect(seen.looks).toBe(2);
  });

  it("is still pending, never a failure, when nothing confirms it in time", async () => {
    const { pub } = pubWith([new WaitForTransactionReceiptTimeoutError({ hash: "0xaa" })], null);
    const e = await paidReceipt(pub, "0xaa", "purchase", quick).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(StillPending);
    expect(e).toMatchObject({ what: "purchase", tx: "0xaa" });
  });
});
