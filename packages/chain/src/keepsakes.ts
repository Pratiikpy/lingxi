/**
 * Growing-up keepsakes (plan 47, A5): 满月 (30 days), 百日 (100) and 周岁 (365). For a pet kept on X Layer, its owner
 * may make each day's keepsake once, in OKB, after the day has passed on the chain's clock and once the pet has a save
 * of that day or later. The page is drawn on chain from the pet's saved state when it is made; it stays with the person
 * who made it. Everything the game shows about keepsakes is read here from the chain.
 *
 * Writes simulate first, so a refusal the contract would give is caught before the wallet opens; `keepsakeRefusal`
 * turns any such error into the reason the screen explains.
 */

import { gasLimited } from "./gas";
import { simulatedFor } from "./receive";
import {
  type Address,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
  type WalletClient,
  decodeEventLog,
  hexToString,
} from "viem";
import { keepsakesAbi } from "./keepsakesAbi";
import type { Deployment } from "./registry";
import { RevertedOnChain, paidReceipt } from "./receipts";
import { revertName } from "./reverts";

/** The days kept, in order. */
export const KEEPSAKE_DAYS = [30, 100, 365] as const;
export type KeepsakeDay = (typeof KEEPSAKE_DAYS)[number];

/** A deployment that may carry the keepsakes. */
export type KeepsakeDeployment = Deployment & { keepsakes?: Address; keepsakesBlock?: number };

/** Each day's state for one pet: when it opens (unix seconds), its price, and its keepsake's token id if made. */
export interface KeepsakeDayState {
  day: KeepsakeDay;
  readyAt: number;
  price: bigint;
  made: bigint | null;
}

export type KeepsakeRefusal =
  | "tooEarly"
  | "notSaved"
  | "alreadyMade"
  | "notPetOwner"
  | "badDay"
  | "priceMoved"
  | "wrongPayment"
  | "notTransferable"
  | "nothingOwed"
  | "transferFailed"
  | "badTerms";

const REFUSALS: Record<string, KeepsakeRefusal> = {
  TooEarly: "tooEarly",
  NotSaved: "notSaved",
  AlreadyMade: "alreadyMade",
  NotPetOwner: "notPetOwner",
  BadDay: "badDay",
  PriceMoved: "priceMoved",
  WrongPayment: "wrongPayment",
  NotTransferable: "notTransferable",
  NothingOwed: "nothingOwed",
  TransferFailed: "transferFailed",
  BadTerms: "badTerms",
};

/** The reason a keepsake call was refused, read from the contract's own error wherever it sits in `e`. */
export function keepsakeRefusal(e: unknown): KeepsakeRefusal | null {
  const name = revertName(e, keepsakesAbi);
  return name && REFUSALS[name] ? REFUSALS[name] : null;
}

const acct = (w: WalletClient) => {
  if (!w.account) throw new Error("no account");
  return w.account;
};

function keepsakesOf(d: KeepsakeDeployment): Address {
  if (!d.keepsakes) throw new Error("the keepsakes are not deployed");
  return d.keepsakes;
}

/**
 * The three days for one pet: when each opens on the chain's clock (from the pet's `born`), its price, and whether it
 * was made. Empty before the keepsakes are deployed.
 */
export async function keepsakeDays(
  pub: PublicClient,
  d: KeepsakeDeployment,
  petId: bigint,
  born: number,
): Promise<KeepsakeDayState[]> {
  if (!d.keepsakes) return [];
  const address = d.keepsakes;
  const got = await pub.multicall({
    allowFailure: false,
    contracts: KEEPSAKE_DAYS.flatMap((day) => [
      { address, abi: keepsakesAbi, functionName: "price" as const, args: [BigInt(day)] as const },
      { address, abi: keepsakesAbi, functionName: "made" as const, args: [petId, BigInt(day)] as const },
    ]),
  });
  return KEEPSAKE_DAYS.map((day, i) => {
    const made = got[2 * i + 1] as bigint;
    return { day, readyAt: born + day * 86_400, price: got[2 * i] as bigint, made: made === 0n ? null : made };
  });
}

/** A keepsake's page as an SVG document, exactly as the chain draws it. */
export async function keepsakePage(pub: PublicClient, d: KeepsakeDeployment, id: bigint): Promise<string> {
  const svg = await pub.readContract({
    address: keepsakesOf(d),
    abi: keepsakesAbi,
    functionName: "pageSvgOf",
    args: [id],
  });
  return hexToString(svg);
}

/** The keepsake a mined `make` minted, from the contract's own event. */
export function keepsakeMadeFrom(receipt: TransactionReceipt, keepsakes: Address): bigint {
  if (receipt.status !== "success") throw new RevertedOnChain("keepsake", receipt.transactionHash);
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== keepsakes.toLowerCase()) continue;
    try {
      const e = decodeEventLog({ abi: keepsakesAbi, data: log.data, topics: log.topics });
      if (e.eventName === "Made") return e.args.keepsake;
    } catch {
      // the keepsake contract's Transfer events
    }
  }
  throw new Error("no keepsake made in this transaction");
}

/**
 * Make a pet's keepsake of `day` at the price the player saw. Refuses before any signature when the wallet lacks the
 * OKB. Returns the transaction and the keepsake's token id.
 */
export async function makeKeepsake(
  pub: PublicClient,
  wallet: WalletClient,
  d: KeepsakeDeployment,
  petId: bigint,
  day: KeepsakeDay,
  price: bigint,
): Promise<{ tx: Hex; id: bigint }> {
  const address = keepsakesOf(d);
  const account = acct(wallet);
  if ((await pub.getBalance({ address: account.address })) < price) throw new Error("notEnoughOkb");
  const { request } = await simulatedFor(pub, account.address, keepsakesAbi, () =>
    pub.simulateContract({
      address,
      abi: keepsakesAbi,
      functionName: "make",
      args: [petId, day, price],
      account,
      value: price,
    }),
  );
  const tx = await wallet.writeContract(await gasLimited(pub, request));
  return { tx, id: keepsakeMadeFrom(await paidReceipt(pub, tx, "keepsake"), address) };
}

/** Send the keepsakes' income to the treasury. Anyone may call it; only the treasury receives. */
export async function withdrawKeepsakeIncome(
  pub: PublicClient,
  wallet: WalletClient,
  d: KeepsakeDeployment,
): Promise<Hex> {
  const { request } = await pub.simulateContract({
    address: keepsakesOf(d),
    abi: keepsakesAbi,
    functionName: "withdraw",
    account: acct(wallet),
  });
  const tx = await wallet.writeContract(await gasLimited(pub, request));
  const r = await pub.waitForTransactionReceipt({ hash: tx });
  if (r.status !== "success") throw new RevertedOnChain("withdraw", tx);
  return tx;
}
