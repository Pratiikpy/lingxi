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

/**
 * The receipt of a paid call, following a wallet's speed-up (the same call at a higher fee, taken as the call itself);
 * a cancel or any other replacement is thrown as CancelledInWallet, never read as the call's own receipt (HB7-4).
 */
export async function paidReceipt(pub: PublicClient, hash: Hex, what: string): Promise<TransactionReceipt> {
  let replaced: { reason: string; by: Hex } | null = null;
  const receipt = await pub.waitForTransactionReceipt({
    hash,
    onReplaced: (r) => {
      replaced = { reason: r.reason, by: r.transaction.hash };
    },
  });
  const r = replaced as { reason: string; by: Hex } | null;
  if (r && r.reason !== "repriced") throw new CancelledInWallet(what, hash, r.by);
  return receipt;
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
