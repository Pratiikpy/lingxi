/**
 * Ids read from a mined transaction's own events. A simulation answers for the state it was run against; between it
 * and the block, someone else's transaction can take the id it returned, so a simulated id is never stored.
 */

import { type Address, type Hex, type PublicClient, type TransactionReceipt, decodeEventLog, parseAbi } from "viem";
import { petRegistryAbi } from "./registryAbi";

/**
 * A transaction X Layer mined and turned down (A22). It was sent, so its network fee was spent: a screen that says
 * "nothing was charged" must not say it of this. The message keeps the old "<what> failed" form.
 */
export class RevertedOnChain extends Error {
  constructor(
    readonly what: string,
    readonly tx: Hex,
  ) {
    super(`${what} failed`);
    this.name = "RevertedOnChain";
  }
}

/**
 * A paid call the player cancelled in the wallet after signing it (HB7-4, W19): the wallet sent another transaction
 * with the same nonce (a cancel, or a different one), so this one never reached X Layer and nothing was bought. Only
 * the replacing transaction's network fee was spent.
 */
export class CancelledInWallet extends Error {
  constructor(
    readonly what: string,
    readonly tx: Hex,
    readonly by: Hex,
  ) {
    super(`${what} cancelled in the wallet`);
    this.name = "CancelledInWallet";
  }
}

/** A write sent but not confirmed in time (A30): it may still land, so the game must not send it again. */
export class StillPending extends Error {
  constructor(
    readonly what: string,
    readonly tx: Hex,
  ) {
    super(`${what} sent, not yet confirmed`);
    this.name = "StillPending";
  }
}

/** How long a paid call is followed before the game says it was sent and is not confirmed yet (HB8-18). */
export const PAID_WAIT_MS = 180_000;
/**
 * How long one look at it lasts. Each look is a fresh wait: viem's watcher drops a block that arrives while it is
 * checking for a replacement, and on a quiet chain no later block wakes it, so a call mined in that block was never
 * seen and timed out after three minutes (HB8-18, the fork; `qa/play/2026-12-08/hb8-ci-e2e1/hb8-18`).
 */
export const PAID_LOOK_MS = 20_000;
/** A look that failed at once (a node that is down) is not repeated faster than this. */
const PAID_PAUSE_MS = 1_000;

/**
 * The receipt of a paid call, following a wallet's speed-up (the same call at a higher fee, taken as the call itself);
 * a cancel or any other replacement is thrown as CancelledInWallet, never read as the call's own receipt (HB7-4).
 *
 * The call has been sent, so a look that times out or a node that fails to answer says nothing about it (HB8-18): it
 * is asked for again, its receipt read straight as well, until `waitMs` has passed; then it is StillPending, never a
 * failure that "changed nothing" (a purchase told so was bought, and a player told so might pay twice).
 */
export async function paidReceipt(
  pub: PublicClient,
  hash: Hex,
  what: string,
  { waitMs = PAID_WAIT_MS, lookMs = PAID_LOOK_MS, pauseMs = PAID_PAUSE_MS } = {},
): Promise<TransactionReceipt> {
  const until = Date.now() + waitMs;
  let replaced: { reason: string; by: Hex } | null = null;
  for (;;) {
    const began = Date.now();
    let receipt: TransactionReceipt | null;
    try {
      receipt = await pub.waitForTransactionReceipt({
        hash,
        timeout: Math.max(1, Math.min(lookMs, until - began)),
        onReplaced: (r) => {
          replaced = { reason: r.reason, by: r.transaction.hash };
        },
      });
    } catch {
      // a node that cannot answer yet is not a failure: no receipt means the wait goes on, and only its end says so
      receipt = await pub.getTransactionReceipt({ hash }).catch(() => null);
    }
    if (receipt) {
      const r = replaced as { reason: string; by: Hex } | null;
      if (r && r.reason !== "repriced") throw new CancelledInWallet(what, hash, r.by);
      return receipt;
    }
    if (Date.now() >= until) throw new StillPending(what, hash);
    const spent = Date.now() - began;
    if (spent < pauseMs) await new Promise((res) => setTimeout(res, pauseMs - spent));
  }
}

const transferAbi = parseAbi(["event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)"]);
const ZERO = "0x0000000000000000000000000000000000000000";
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The circuit a tape-out minted: the processor's ERC-721 Transfer from 0x0 to `to`. */
export function circuitIdFrom(receipt: TransactionReceipt, processor: Address, to: Address): bigint {
  if (receipt.status !== "success") throw new RevertedOnChain("tape-out", receipt.transactionHash);
  const ids: bigint[] = [];
  for (const log of receipt.logs) {
    if (!same(log.address, processor)) continue;
    try {
      const e = decodeEventLog({ abi: transferAbi, data: log.data, topics: log.topics });
      if (e.eventName === "Transfer" && same(e.args.from, ZERO) && same(e.args.to, to)) ids.push(e.args.tokenId);
    } catch {
      // another of the processor's events
    }
  }
  if (ids.length > 1) throw new Error("the tape-out minted more than one circuit");
  if (!ids.length) throw new Error("no circuit minted to us in this transaction");
  return ids[0]!;
}

/** The pet a hatch created: the registry's Hatched event for `to`. */
export function hatchedPetIdFrom(receipt: TransactionReceipt, registry: Address, to: Address): bigint {
  if (receipt.status !== "success") throw new RevertedOnChain("hatch", receipt.transactionHash);
  for (const log of receipt.logs) {
    if (!same(log.address, registry)) continue;
    try {
      const e = decodeEventLog({ abi: petRegistryAbi, data: log.data, topics: log.topics });
      if (e.eventName === "Hatched" && same(e.args.to, to)) return e.args.petId;
    } catch {
      // another of the registry's events
    }
  }
  throw new Error("no pet hatched for us in this transaction");
}
