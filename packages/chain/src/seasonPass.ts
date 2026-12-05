/**
 * The season pass (plan 47, A4): one pass per season of the world, bought once in OKB while that season is on and kept
 * for good. It gives the season's five pieces (an outfit set of three and two home pieces) as item copies on the BEM
 * market, and records that the wallet holds the pass, which opens the season's courtyard. The contract counts seasons
 * from the same clock as the game (16 November 2026, 28 days each); everything the game shows about passes is read
 * here from the chain.
 *
 * Writes simulate first, so a refusal the contract would give is caught before the wallet opens; `passRefusal` turns
 * any such error into the reason the screen explains.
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
} from "viem";
import { seasonPassAbi } from "./seasonPassAbi";
import type { Deployment } from "./registry";
import { RevertedOnChain } from "./receipts";
import { revertName } from "./reverts";

/** The world's seasons in the contract's order (packages/game/src/worldSeason.ts keeps the same order). */
export const PASS_SEASONS = ["blossom", "lantern", "harvest", "frost"] as const;
export type PassSeason = (typeof PASS_SEASONS)[number];

/** A deployment that may carry the season pass, with each edition's five item ids by the art's piece ids. */
export type PassDeployment = Deployment & {
  seasonPass?: Address;
  seasonPassBlock?: number;
  /** season => piece id (packages/art/src/season.ts) => item id on the BEM market */
  seasonItems?: Partial<Record<PassSeason, Record<string, number>>>;
};

export interface PassEdition {
  /** edition id on chain, from 1 */
  id: number;
  season: PassSeason;
  /** OKB (wei) per pass */
  price: bigint;
  sold: number;
  /** the five item ids on the BEM market, in the contract's order (head, face, held, two home pieces) */
  items: number[];
}

/** Why the contract refused, in the words the screens use; null when the error is not one of its refusals. */
export type PassRefusal =
  | "notInSeason"
  | "alreadyOwned"
  | "priceMoved"
  | "wrongPayment"
  | "noEdition"
  | "badTerms"
  | "nothingOwed"
  | "transferFailed"
  | "soldOut";

const REFUSALS: Record<string, PassRefusal> = {
  NotInSeason: "notInSeason",
  AlreadyOwned: "alreadyOwned",
  PriceMoved: "priceMoved",
  WrongPayment: "wrongPayment",
  NoEdition: "noEdition",
  BadTerms: "badTerms",
  NothingOwed: "nothingOwed",
  TransferFailed: "transferFailed",
};

/** The market's refusals a purchase can meet when an item's copies or the pass's grant run out. */
const marketRefusals = [
  { type: "error", name: "SoldOut", inputs: [] },
  { type: "error", name: "NotMinter", inputs: [] },
  { type: "error", name: "OverCap", inputs: [] },
] as const;

/** The reason a season-pass call was refused, read from the contract's own error wherever it sits in `e`. */
export function passRefusal(e: unknown): PassRefusal | null {
  const name = revertName(e, seasonPassAbi);
  if (name && REFUSALS[name]) return REFUSALS[name];
  const market = revertName(e, marketRefusals);
  return market ? "soldOut" : null;
}

const acct = (w: WalletClient) => {
  if (!w.account) throw new Error("no account");
  return w.account;
};

function passOf(d: PassDeployment): Address {
  if (!d.seasonPass) throw new Error("the season pass is not deployed");
  return d.seasonPass;
}

const seasonName = (i: number): PassSeason => {
  const s = PASS_SEASONS[i];
  if (!s) throw new Error(`unknown season ${i}`);
  return s;
};

/** Every edition on chain, in edition order. Empty before the pass is deployed. */
export async function readEditions(pub: PublicClient, d: PassDeployment): Promise<PassEdition[]> {
  if (!d.seasonPass) return [];
  const address = d.seasonPass;
  const n = Number(await pub.readContract({ address, abi: seasonPassAbi, functionName: "editions" }));
  if (n === 0) return [];
  const got = await pub.multicall({
    allowFailure: false,
    contracts: Array.from({ length: n }, (_, i) => ({
      address,
      abi: seasonPassAbi,
      functionName: "edition" as const,
      args: [BigInt(i + 1)] as const,
    })),
  });
  return got.map((e, i) => ({
    id: i + 1,
    season: seasonName(e.season),
    price: e.price,
    sold: Number(e.sold),
    items: e.items.map(Number),
  }));
}

/** The world's season by the contract's clock at the chain's latest block; null before the clock began. */
export async function seasonOnChain(pub: PublicClient, d: PassDeployment): Promise<PassSeason | null> {
  const i = await pub.readContract({ address: passOf(d), abi: seasonPassAbi, functionName: "seasonNow" });
  return i === 255 ? null : seasonName(i);
}

/** The seasons whose pass a wallet holds. Empty before the pass is deployed. */
export async function passesHeld(pub: PublicClient, d: PassDeployment, who: Address): Promise<PassSeason[]> {
  if (!d.seasonPass) return [];
  const [has, editions] = await Promise.all([
    pub.readContract({ address: d.seasonPass, abi: seasonPassAbi, functionName: "passesOf", args: [who] }),
    readEditions(pub, d),
  ]);
  return editions.filter((e, i) => has[i] === true).map((e) => e.season);
}

/** The edition a mined purchase bought and who holds it, from the contract's own event. */
export function passBoughtFrom(receipt: TransactionReceipt, pass: Address): { edition: number; to: Address } {
  if (receipt.status !== "success") throw new RevertedOnChain("season pass", receipt.transactionHash);
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== pass.toLowerCase()) continue;
    try {
      const e = decodeEventLog({ abi: seasonPassAbi, data: log.data, topics: log.topics });
      if (e.eventName === "Bought") return { edition: Number(e.args.edition), to: e.args.to };
    } catch {
      // not one of the pass's events
    }
  }
  throw new Error("no pass bought in this transaction");
}

/**
 * Buy an edition's pass for `to` (the wallet itself, or a friend's address) at the price the player saw. Refuses
 * before any signature when the wallet lacks the OKB. Returns the transaction.
 */
export async function buyPass(
  pub: PublicClient,
  wallet: WalletClient,
  d: PassDeployment,
  edition: number,
  to: Address,
  price: bigint,
): Promise<Hex> {
  const address = passOf(d);
  const account = acct(wallet);
  if ((await pub.getBalance({ address: account.address })) < price) throw new Error("notEnoughOkb");
  const { request } = await simulatedFor(pub, to, seasonPassAbi, () =>
    pub.simulateContract({
      address,
      abi: seasonPassAbi,
      functionName: "buy",
      args: [BigInt(edition), to, price],
      account,
      value: price,
    }),
  );
  const tx = await wallet.writeContract(await gasLimited(pub, request));
  passBoughtFrom(await pub.waitForTransactionReceipt({ hash: tx }), address);
  return tx;
}

/** Send the pass's income to the treasury. Anyone may call it; only the treasury receives. */
export async function withdrawPassIncome(pub: PublicClient, wallet: WalletClient, d: PassDeployment): Promise<Hex> {
  const { request } = await pub.simulateContract({
    address: passOf(d),
    abi: seasonPassAbi,
    functionName: "withdraw",
    account: acct(wallet),
  });
  const tx = await wallet.writeContract(await gasLimited(pub, request));
  const r = await pub.waitForTransactionReceipt({ hash: tx });
  if (r.status !== "success") throw new RevertedOnChain("withdraw", tx);
  return tx;
}
