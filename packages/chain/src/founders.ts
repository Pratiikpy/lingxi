/**
 * Founder eggs (plan 47, A3): a numbered run of 419 eggs sold in OKB for 14 days, the first day for TapeOut holders.
 * An egg makes one pet a founder for good, either by hatching a new pet from it or by crowning a pet already kept on
 * X Layer; the egg is burned and its number recorded against the pet. FounderLook then draws that pet in its line's
 * dawn colours. Everything the game shows about founders is read here from the chain, never from a save file.
 *
 * Writes simulate first, so a refusal the contract would give is caught before the wallet opens; `founderRefusal`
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
} from "viem";
import { founderEggsAbi } from "./founderEggsAbi";
import type { GiftWay } from "./holderGift";
import type { Deployment } from "./registry";
import { RevertedOnChain } from "./receipts";
import { revertName } from "./reverts";

/** A deployment that may carry the founder eggs. */
export type FounderDeployment = Deployment & {
  founderEggs?: Address;
  founderEggsBlock?: number;
  founderLook?: Address;
};

export const FOUNDER_PHASES = ["before", "holders", "open", "closed"] as const;
export type FounderPhase = (typeof FOUNDER_PHASES)[number];

export interface FounderSale {
  /** OKB (wei) per egg */
  price: bigint;
  supply: number;
  reserve: number;
  perWallet: number;
  sold: number;
  gifted: number;
  /** eggs hatched or crowned, so burned */
  used: number;
  /** eggs still for sale */
  left: number;
  /** unix seconds: holders may buy from `opens`, everyone from `holderEnds`, nobody from `closes` */
  opens: number;
  holderEnds: number;
  closes: number;
  /** where the sale stands at the chain's latest block */
  phase: FounderPhase;
}

/** Why the contract refused, in the words the screens use; null when the error is not one of its refusals. */
export type FounderRefusal =
  | "notOpen"
  | "soldOut"
  | "walletFull"
  | "priceMoved"
  | "wrongPayment"
  | "notHolder"
  | "tokenTied"
  | "unknownCollection"
  | "notEggOwner"
  | "notPetOwner"
  | "alreadyFounder"
  | "reserveSpent"
  | "saleClosed"
  | "nothingOwed"
  | "transferFailed"
  | "badTerms"
  | "notStarter";

const REFUSALS: Record<string, FounderRefusal> = {
  NotOpen: "notOpen",
  SoldOut: "soldOut",
  WalletFull: "walletFull",
  PriceMoved: "priceMoved",
  WrongPayment: "wrongPayment",
  NotHolder: "notHolder",
  TokenTied: "tokenTied",
  UnknownCollection: "unknownCollection",
  NotEggOwner: "notEggOwner",
  NotPetOwner: "notPetOwner",
  AlreadyFounder: "alreadyFounder",
  ReserveSpent: "reserveSpent",
  SaleClosed: "saleClosed",
  NothingOwed: "nothingOwed",
  TransferFailed: "transferFailed",
  BadTerms: "badTerms",
};

/** The registry's refusal a hatch can meet (a brain that is not an approved starter), by its selector's name. */
const registryRefusals = [{ type: "error", name: "NotStarter", inputs: [] }] as const;

/** The reason a founder-egg call was refused, read from the contract's own error wherever it sits in `e`. */
export function founderRefusal(e: unknown): FounderRefusal | null {
  const name = revertName(e, founderEggsAbi);
  if (name && REFUSALS[name]) return REFUSALS[name];
  return revertName(e, registryRefusals) === "NotStarter" ? "notStarter" : null;
}

const acct = (w: WalletClient) => {
  if (!w.account) throw new Error("no account");
  return w.account;
};

function eggsOf(d: FounderDeployment): Address {
  if (!d.founderEggs) throw new Error("founder eggs are not deployed");
  return d.founderEggs;
}

/** The whole sale in one read: terms, counts, eggs left and the phase now. Null before the eggs are deployed. */
export async function readFounderSale(pub: PublicClient, d: FounderDeployment): Promise<FounderSale | null> {
  if (!d.founderEggs) return null;
  const s = await pub.readContract({ address: d.founderEggs, abi: founderEggsAbi, functionName: "saleState" });
  const phase = FOUNDER_PHASES[s.phase];
  if (!phase) throw new Error(`unknown sale phase ${s.phase}`);
  return {
    price: s.price,
    supply: Number(s.supply),
    reserve: Number(s.reserve),
    perWallet: Number(s.perWallet),
    sold: Number(s.sold),
    gifted: Number(s.gifted),
    used: Number(s.used),
    left: Number(s.left),
    opens: Number(s.opens),
    holderEnds: Number(s.holderEnds),
    closes: Number(s.closes),
    phase,
  };
}

/** The founder number of each pet (0 = not a founder), in one call, keyed by pet id. */
export async function founderNumbers(
  pub: PublicClient,
  d: FounderDeployment,
  petIds: readonly bigint[],
): Promise<Record<string, number>> {
  if (!d.founderEggs || petIds.length === 0) return {};
  const got = await pub.readContract({
    address: d.founderEggs,
    abi: founderEggsAbi,
    functionName: "numbersOf",
    args: [petIds],
  });
  return Object.fromEntries(petIds.map((id, i) => [id.toString(), Number(got[i] ?? 0n)]));
}

/**
 * The unused eggs a wallet holds, lowest number first. The collection does not list tokens by owner, so the owner of
 * every egg minted so far (at most 419) is read in one multicall; a used egg no longer exists and is skipped.
 */
export async function eggsHeldBy(pub: PublicClient, d: FounderDeployment, who: Address): Promise<bigint[]> {
  const address = eggsOf(d);
  const [sold, gifted] = await Promise.all([
    pub.readContract({ address, abi: founderEggsAbi, functionName: "sold" }),
    pub.readContract({ address, abi: founderEggsAbi, functionName: "gifted" }),
  ]);
  const minted = Number(sold + gifted);
  if (minted === 0) return [];
  const ids = Array.from({ length: minted }, (_, i) => BigInt(i + 1));
  const owners = await pub.multicall({
    allowFailure: true,
    contracts: ids.map((id) => ({
      address,
      abi: founderEggsAbi,
      functionName: "ownerOf" as const,
      args: [id] as const,
    })),
  });
  const me = who.toLowerCase();
  return ids.filter((_, i) => {
    const o = owners[i];
    return o?.status === "success" && String(o.result).toLowerCase() === me;
  });
}

/** What a wallet may still buy, what that costs, and whether it holds the OKB for it. */
export async function founderReadiness(
  pub: PublicClient,
  d: FounderDeployment,
  who: Address,
  quantity: number,
): Promise<{ bought: number; room: number; cost: bigint; balance: bigint; enough: boolean }> {
  const address = eggsOf(d);
  const [bought, perWallet, price, balance] = await Promise.all([
    pub.readContract({ address, abi: founderEggsAbi, functionName: "boughtBy", args: [who] }),
    pub.readContract({ address, abi: founderEggsAbi, functionName: "perWallet" }),
    pub.readContract({ address, abi: founderEggsAbi, functionName: "price" }),
    pub.getBalance({ address: who }),
  ]);
  const cost = price * BigInt(quantity);
  return { bought: Number(bought), room: Number(perWallet - bought), cost, balance, enough: balance >= cost };
}

/**
 * The wallet a holder NFT is tied to for founder eggs (the first that bought with it), or null when it is free. A
 * token tied to another wallet cannot open the holders' day to this one.
 */
export async function founderNftBuyer(
  pub: PublicClient,
  d: FounderDeployment,
  collection: Address,
  tokenId: bigint,
): Promise<Address | null> {
  const w = await pub.readContract({
    address: eggsOf(d),
    abi: founderEggsAbi,
    functionName: "nftBuyer",
    args: [collection, tokenId],
  });
  return /^0x0{40}$/i.test(w) ? null : w;
}

/** The egg ids a mined purchase or gift made, from the contract's own event. */
export function eggsBoughtFrom(receipt: TransactionReceipt, eggs: Address): bigint[] {
  if (receipt.status !== "success") throw new RevertedOnChain("purchase", receipt.transactionHash);
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== eggs.toLowerCase()) continue;
    try {
      const e = decodeEventLog({ abi: founderEggsAbi, data: log.data, topics: log.topics });
      if (e.eventName === "Bought" || e.eventName === "Gifted")
        return Array.from({ length: Number(e.args.quantity) }, (_, i) => e.args.firstEgg + BigInt(i));
    } catch {
      // the egg contract's Transfer events
    }
  }
  throw new Error("no eggs bought in this transaction");
}

/** The pet a mined hatch or crown numbered, from the contract's own `Founded` event. */
export function founderFrom(receipt: TransactionReceipt, eggs: Address): { eggId: bigint; petId: bigint } {
  if (receipt.status !== "success") throw new RevertedOnChain("founder", receipt.transactionHash);
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== eggs.toLowerCase()) continue;
    try {
      const e = decodeEventLog({ abi: founderEggsAbi, data: log.data, topics: log.topics });
      if (e.eventName === "Founded") return { eggId: e.args.eggId, petId: e.args.petId };
    } catch {
      // the egg contract's Transfer events
    }
  }
  throw new Error("no founder made in this transaction");
}

/**
 * Buy eggs at the price the player saw: in the open sale with no `way`, or on the holders' day with a holder way
 * found by the holder gift's helpers (`giftWaysOf`, `snapshotWay`), whose checks the egg contract shares. Refuses
 * before any signature when the wallet lacks the OKB. Returns the transaction and the egg numbers it bought.
 */
export async function buyFounderEggs(
  pub: PublicClient,
  wallet: WalletClient,
  d: FounderDeployment,
  quantity: number,
  price: bigint,
  way?: GiftWay,
): Promise<{ tx: Hex; eggs: bigint[] }> {
  const address = eggsOf(d);
  const account = acct(wallet);
  const q = BigInt(quantity);
  const value = price * q;
  if ((await pub.getBalance({ address: account.address })) < value) throw new Error("notEnoughOkb");
  const at = { address, abi: founderEggsAbi, account, value } as const;
  let tx: Hex;
  if (!way) {
    tx = await wallet.writeContract(
      await gasLimited(
        pub,
        (
          await simulatedFor(pub, account.address, founderEggsAbi, () =>
            pub.simulateContract({ ...at, functionName: "buy", args: [q, price] }),
          )
        ).request,
      ),
    );
  } else if (way.kind === "nft") {
    tx = await wallet.writeContract(
      await gasLimited(
        pub,
        (
          await simulatedFor(pub, account.address, founderEggsAbi, () =>
            pub.simulateContract({
              ...at,
              functionName: "buyAsHolderWithNft",
              args: [way.collection, way.tokenId, q, price],
            }),
          )
        ).request,
      ),
    );
  } else {
    tx = await wallet.writeContract(
      await gasLimited(
        pub,
        (
          await simulatedFor(pub, account.address, founderEggsAbi, () =>
            pub.simulateContract({
              ...at,
              functionName: "buyAsHolderWithSnapshot",
              args: [way.bem, way.fab, way.proof, q, price],
            }),
          )
        ).request,
      ),
    );
  }
  return { tx, eggs: eggsBoughtFrom(await pub.waitForTransactionReceipt({ hash: tx }), address) };
}

/**
 * Hatch a new founder pet from an egg the wallet owns, with an approved starter brain, as an ordinary hatch does.
 * Returns the transaction and the new pet's id, read from the mined event.
 */
export async function hatchFounder(
  pub: PublicClient,
  wallet: WalletClient,
  d: FounderDeployment,
  eggId: bigint,
  line: number,
  processor: Address,
  brainId: bigint,
  initialState: bigint,
): Promise<{ tx: Hex; petId: bigint }> {
  const address = eggsOf(d);
  const { request } = await pub.simulateContract({
    address,
    abi: founderEggsAbi,
    functionName: "hatch",
    args: [eggId, line, processor, brainId, initialState],
    account: acct(wallet),
  });
  const tx = await wallet.writeContract(await gasLimited(pub, request));
  return { tx, petId: founderFrom(await pub.waitForTransactionReceipt({ hash: tx }), address).petId };
}

/** Give a pet the wallet keeps on chain the founder's mark from an egg the wallet owns. */
export async function crownPet(
  pub: PublicClient,
  wallet: WalletClient,
  d: FounderDeployment,
  eggId: bigint,
  petId: bigint,
): Promise<Hex> {
  const address = eggsOf(d);
  const { request } = await pub.simulateContract({
    address,
    abi: founderEggsAbi,
    functionName: "crown",
    args: [eggId, petId],
    account: acct(wallet),
  });
  const tx = await wallet.writeContract(await gasLimited(pub, request));
  founderFrom(await pub.waitForTransactionReceipt({ hash: tx }), address);
  return tx;
}

/** Send the sale's income to the treasury (anyone may). Returns the transaction and the amount sent. */
export async function withdrawFounderIncome(
  pub: PublicClient,
  wallet: WalletClient,
  d: FounderDeployment,
): Promise<{ tx: Hex; amount: bigint }> {
  const address = eggsOf(d);
  const amount = await pub.getBalance({ address });
  const { request } = await pub.simulateContract({
    address,
    abi: founderEggsAbi,
    functionName: "withdraw",
    account: acct(wallet),
  });
  const tx = await wallet.writeContract(await gasLimited(pub, request));
  const r = await pub.waitForTransactionReceipt({ hash: tx });
  if (r.status !== "success") throw new RevertedOnChain("withdraw", tx);
  return { tx, amount };
}
