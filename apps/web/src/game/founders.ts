/**
 * Founder eggs in the browser (plan 47 A3, BUILD-STATUS 402): the sale as X Layer holds it, the unused eggs a wallet
 * holds, buying (in the open sale, or on the holders' first day with the same proof the holder pin takes), crowning a
 * pet the wallet keeps, and each of this device's pets' founder numbers, read from FounderEggs on every load. Hatching
 * a new pet from an egg (and keeping a pet raised here as a founder) goes through the chain store's keep, which treats it
 * like any other keep: one hatch, never sent twice, the starter brain, then the pet's own circuit.
 *
 * Loaded only when a founder screen opens or the game reads its pets' numbers (P3): nothing here is in the first screen.
 */
import { create } from "zustand";
import type { Address } from "viem";
import {
  type FounderDeployment,
  type FounderSale,
  type GiftWay,
  buyFounderEggs,
  crownPet,
  eggsHeldBy,
  founderReadiness,
  founderNftBuyer,
  eggsBoughtFrom,
  founderFrom,
  founderNumbers,
  paidReceipt,
  readFounderSale,
} from "@lingxi/chain";
import type { Pet } from "@lingxi/game";
import { connectWallet, accountOf } from "./chainHelpers";
import { records, store, petKey, type ChainRecord } from "./chainRecords";
import { deployment, publicClient, walletAddress } from "./network";
import { useGame } from "./store";
import { test1Lookup } from "./test1Lookup";
import { useFounderMarks } from "./founderMarks";
import { useLive } from "./live";
import { saveWrite, useSaveState } from "./saveRuntime";

const founderDeployment = (): FounderDeployment | undefined => deployment as FounderDeployment | undefined;

/** Whether this build plays against a deployment that has the founder eggs. */
export const foundersOn = (): boolean => !!founderDeployment()?.founderEggs;

export { type FounderProblem, founderProblem } from "./founderProblem";

interface FounderState {
  /** the sale as last read; null before the first reading */
  sale: FounderSale | null;
  saleState: "idle" | "reading" | "ok" | "error";
  /** the wallet last checked or connected here (lower case) */
  wallet: string | null;
  /** unused eggs by wallet (lower case), lowest number first */
  eggs: Record<string, number[]>;
  /** eggs each wallet (lower case) has bought so far, as the contract counts them against its cap */
  bought: Record<string, number>;
  /** wallets (lower case) whose last reading X Layer did not answer: what they bought is not known */
  unread: Record<string, true>;
}

/**
 * F4: the wallet checked or connected here survives a reload, so the game does not offer eggs a wallet may no longer buy
 * or ask to check it again. Only its public address is kept, never a key; it is a save like the others (it travels when
 * the pets move, and nothing in it can act for the player).
 */
const WALLET_KEY = "lingxi.founders.wallet.v1";
const ADDRESS = /^0x[0-9a-f]{40}$/;

function savedWallet(): string | null {
  try {
    const v = localStorage.getItem(WALLET_KEY)?.toLowerCase() ?? null;
    return v && ADDRESS.test(v) ? v : null;
  } catch {
    return null;
  }
}

export const useFounders = create<FounderState>(() => ({
  sale: null,
  saleState: "idle",
  wallet: savedWallet(),
  eggs: {},
  bought: {},
  unread: {},
}));

/** Keeps the wallet's address, once this tab plays the game (a write before that is refused, so it is made again). */
const keepWallet = () => {
  const w = useFounders.getState().wallet;
  if (w && ADDRESS.test(w) && w !== savedWallet()) saveWrite(WALLET_KEY, w);
};
useFounders.subscribe((s, was) => s.wallet !== was.wallet && keepWallet());
useSaveState.subscribe((s, was) => s.role === "writer" && was.role !== "writer" && keepWallet());

/** Read the sale's terms, counts and phase. */
export async function readSale(): Promise<FounderSale | null> {
  const d = founderDeployment();
  if (!d?.founderEggs) return null;
  useFounders.setState((s) => ({ saleState: s.sale ? s.saleState : "reading" }));
  try {
    const sale = await readFounderSale(publicClient, d);
    useFounders.setState({ sale, saleState: "ok" });
    return sale;
  } catch {
    useFounders.setState({ saleState: "error" });
    return null;
  }
}

/** Read the unused eggs a wallet holds (nothing is signed). Keeps the last reading when X Layer cannot answer. */
export async function readEggs(wallet: string): Promise<number[] | null> {
  const d = founderDeployment();
  if (!d?.founderEggs || !/^0x[0-9a-fA-F]{40}$/.test(wallet)) return null;
  try {
    const [held, ready] = await Promise.all([
      eggsHeldBy(publicClient, d, wallet as Address).then((ids) => ids.map(Number)),
      founderReadiness(publicClient, d, wallet as Address, 1),
    ]);
    const w = wallet.toLowerCase();
    useFounders.setState((s) => {
      const { [w]: _was, ...unread } = s.unread;
      return { eggs: { ...s.eggs, [w]: held }, bought: { ...s.bought, [w]: ready.bought }, unread };
    });
    // the wallet checked or connected here: its lowest egg is the egg screen's fourth choice
    if (useFounders.getState().wallet === wallet.toLowerCase())
      useFounderMarks.setState({ walletEgg: held[0] ?? null });
    return held;
  } catch {
    useFounders.setState((s) => ({ unread: { ...s.unread, [wallet.toLowerCase()]: true } }));
    return null;
  }
}

/** Ask the wallet for its address only (no network switch, nothing to sign) and read its eggs. */
export async function checkWallet(): Promise<{ wallet: string; eggs: number[] }> {
  const who = (await walletAddress()).toLowerCase();
  useFounders.setState({ wallet: who });
  const eggs = await readEggs(who);
  if (!eggs) throw new Error("unread");
  return { wallet: who, eggs };
}

/** The wallets whose eggs this device can know without asking: owners of its kept pets, and the one last checked. */
export function knownWallets(): string[] {
  const w = useFounders.getState().wallet;
  return [...new Set([...(w ? [w] : []), ...Object.values(records).map((r) => r.owner.toLowerCase())])].filter((a) =>
    ADDRESS.test(a),
  );
}

/** The lowest unused egg any known wallet holds, with the wallet; null when none does. */
export function eggToUse(eggs: Record<string, number[]>, prefer?: string): { wallet: string; egg: number } | null {
  const order = [...(prefer ? [prefer.toLowerCase()] : []), ...Object.keys(eggs)];
  for (const w of order) {
    const first = eggs[w]?.[0];
    if (first !== undefined) return { wallet: w, egg: first };
  }
  return null;
}

/**
 * A holder way into the first day's sale for this wallet, found from the chain as the holder pin finds one: the BEM
 * and FAB snapshot first (it ties no NFT), then a Rig, then a TapeCode-Test1, skipping an NFT the egg contract has tied
 * to another wallet. Null when the wallet is no holder.
 */
export async function holderWayFor(who: Address): Promise<GiftWay | null> {
  const d = founderDeployment();
  if (!d?.founderEggs) return null;
  const { giftTerms, loadSnapshot, snapshotWay, test1TokensOf } = await import("@lingxi/chain/holderGift");
  const t = await giftTerms(publicClient, d);
  if (!t) return null;
  try {
    const file = await (await fetch(new URL("holder-snapshot.json", document.baseURI))).json();
    const way = snapshotWay(loadSnapshot(file, t), t, who);
    if (way) return way;
  } catch {
    // no snapshot file to read: the NFTs are still asked about
  }
  const free = async (collection: Address, id: bigint) => {
    const tied = await founderNftBuyer(publicClient, d, collection, id);
    return !tied || tied.toLowerCase() === who.toLowerCase();
  };
  const nft = [
    {
      type: "function",
      name: "balanceOf",
      stateMutability: "view",
      inputs: [{ type: "address" }],
      outputs: [{ type: "uint256" }],
    },
    {
      type: "function",
      name: "tokenOfOwnerByIndex",
      stateMutability: "view",
      inputs: [{ type: "address" }, { type: "uint256" }],
      outputs: [{ type: "uint256" }],
    },
  ] as const;
  const rigs = await publicClient.readContract({ address: t.rig, abi: nft, functionName: "balanceOf", args: [who] });
  for (let i = 0n; i < rigs && i < 20n; i++) {
    const id = await publicClient.readContract({
      address: t.rig,
      abi: nft,
      functionName: "tokenOfOwnerByIndex",
      args: [who, i],
    });
    if (await free(t.rig, id)) return { kind: "nft", collection: t.rig, tokenId: id, label: "rig" };
  }
  const test1 = await test1TokensOf(publicClient, t, who, await test1Lookup(who));
  for (const id of [...test1.unused, ...test1.used])
    if (await free(t.test1, id)) return { kind: "nft", collection: t.test1, tokenId: id, label: "test1" };
  return null;
}

/**
 * Buy eggs at the price on screen: the wallet opens on X Layer, the sale is read again so a moved price or a closed
 * window is said before anything is signed, and on the holders' day the holder way is found first. Returns the
 * transaction and the egg numbers bought; the counts and this wallet's eggs are read again after.
 */
export async function buyEggs(
  quantity: number,
  shownPrice: bigint,
  onStep: (s: "wallet" | "holder" | "confirm") => void,
): Promise<{ tx: string; eggs: number[]; wallet: string; holder: GiftWay["label"] | null }> {
  const d = founderDeployment();
  if (!d?.founderEggs) throw new Error("failed");
  onStep("wallet");
  const wallet = await connectWallet();
  const who = accountOf(wallet).address;
  useFounders.setState({ wallet: who.toLowerCase() });
  // what the wallet holds is shown whatever the purchase comes to
  void readEggs(who);
  const sale = await readFounderSale(publicClient, d);
  if (!sale) throw new Error("unread");
  useFounders.setState({ sale, saleState: "ok" });
  if (sale.price !== shownPrice) throw new Error("PriceMoved()");
  if (sale.phase === "closed") throw new Error("SaleClosed()");
  if (sale.phase === "before") throw new Error("NotOpen()");
  if (sale.left < quantity) throw new Error("SoldOut()");
  let way: GiftWay | undefined;
  if (sale.phase === "holders") {
    onStep("holder");
    way = (await holderWayFor(who)) ?? undefined;
    if (!way) throw new Error("noHolderWay");
  }
  onStep("confirm");
  const out = await buyFounderEggs(publicClient, wallet, d, quantity, sale.price, way);
  void readSale();
  await readEggs(who);
  return { tx: out.tx, eggs: out.eggs.map(Number), wallet: who.toLowerCase(), holder: way?.label ?? null };
}

/** How long a purchase X Layer has not confirmed yet is followed after the card has said so (HB8-18). */
const FOLLOW_MS = 10 * 60_000;

/**
 * A purchase sent and not confirmed yet (StillPending, HB8-18), followed until X Layer confirms it: the eggs it bought,
 * or null when it was turned down or still not confirmed. Either way the counts and the wallet's eggs are read again,
 * so the card shows what X Layer holds.
 */
export async function followPurchase(tx: string): Promise<number[] | null> {
  const d = founderDeployment();
  if (!d?.founderEggs) return null;
  try {
    const r = await paidReceipt(publicClient, tx as `0x${string}`, "purchase", { waitMs: FOLLOW_MS });
    return eggsBoughtFrom(r, d.founderEggs).map(Number);
  } catch {
    return null;
  } finally {
    void readSale();
    const who = useFounders.getState().wallet;
    if (who) void readEggs(who);
  }
}

/** Put a founder number read from X Layer on a pet's record (0 takes it off), and show it everywhere at once. */
function markRecord(pet: Pick<Pet, "bornAt">, rec: ChainRecord, n: number): void {
  const { founder: _was, ...rest } = rec;
  // chain.ts shows the active pet's record as soon as it is stored (chainRecords' whenStored)
  store(pet as Pet, n > 0 ? { ...rest, founder: n } : rest);
  // so friends in the same room see the dawn colours without waiting for the server's next reading
  if ((rec.founder ?? 0) !== n) useLive.getState().recrown();
}

/** Read every kept pet's founder number from FounderEggs and put it on its record (on every load, and after a use). */
export async function refreshOwnNumbers(): Promise<void> {
  const d = founderDeployment();
  if (!d?.founderEggs) return;
  const pets = useGame.getState().pets;
  const kept = pets.flatMap((p) => {
    const r = records[petKey(p)];
    return r && /^\d{1,20}$/.test(r.petId) ? [{ p, r }] : [];
  });
  if (!kept.length) return;
  try {
    const got = await founderNumbers(
      publicClient,
      d,
      kept.map((k) => BigInt(k.r.petId)),
    );
    for (const { p, r } of kept) {
      const n = got[r.petId] ?? 0;
      if ((r.founder ?? 0) !== n) markRecord(p, records[petKey(p)] ?? r, n);
    }
  } catch {
    // the last reading stays until X Layer answers
  }
}

/** Read one kept pet's number after its egg was used; returns it. */
export async function refreshNumber(pet: Pet): Promise<number> {
  const d = founderDeployment();
  const r = records[petKey(pet)];
  if (!d?.founderEggs || !r) return 0;
  const n = (await founderNumbers(publicClient, d, [BigInt(r.petId)]))[r.petId] ?? 0;
  markRecord(pet, records[petKey(pet)] ?? r, n);
  return n;
}

/**
 * A crown sent and not confirmed yet (StillPending, HB8-18), followed until X Layer confirms it: the pet's founder
 * number, or null when it was turned down or still not confirmed. The pet's number, the wallet's eggs and the sale are
 * read again either way.
 */
export async function followCrown(pet: Pet, tx: string): Promise<number | null> {
  const d = founderDeployment();
  if (!d?.founderEggs) return null;
  try {
    founderFrom(await paidReceipt(publicClient, tx as `0x${string}`, "crown", { waitMs: FOLLOW_MS }), d.founderEggs);
    const n = await refreshNumber(pet);
    return n > 0 ? n : null;
  } catch {
    return null;
  } finally {
    const who = useFounders.getState().wallet;
    if (who) void readEggs(who);
    void readSale();
  }
}

/**
 * Give a pet the player keeps on X Layer the founder's mark from an egg its wallet holds: the wallet that owns the pet
 * must be the one that opens, and a pet this device's own key holds must move to that wallet first.
 */
export async function crown(pet: Pet, egg: number, onStep: (s: "wallet" | "confirm") => void): Promise<string> {
  const d = founderDeployment();
  const r = records[petKey(pet)];
  if (!d?.founderEggs || !r) throw new Error("failed");
  if (r.device) throw new Error("deviceKept");
  onStep("wallet");
  const wallet = await connectWallet();
  const who = accountOf(wallet).address;
  useFounders.setState({ wallet: who.toLowerCase() });
  if (who.toLowerCase() !== r.owner.toLowerCase()) throw new Error("otherWallet");
  onStep("confirm");
  const tx = await crownPet(publicClient, wallet, d, BigInt(egg), BigInt(r.petId));
  await refreshNumber(pet);
  await readEggs(who);
  void readSale();
  return tx;
}
