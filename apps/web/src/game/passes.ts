/**
 * The season pass in the browser (plan 47 A4, BUILD-STATUS 403): the editions as SeasonPass on X Layer holds them, the
 * seasons a wallet holds, buying a pass for this wallet or a friend's at the price on screen, and what the player's
 * wallets hold of the passes' pieces (read with the shop's pieces in chainDecor.ts, so the wardrobe, the home and the
 * courtyard follow the chain). Every refusal the contract would give is found before the wallet is asked to sign.
 *
 * Loaded only where the deployment has the pass and a season screen opens or the chain pieces are read (P3).
 */
import { create } from "zustand";
import { type Address, isAddress } from "viem";
import {
  type PassDeployment,
  type PassEdition,
  type PassSeason,
  buyPass,
  outfitMarketV2Abi,
  paidReceipt,
  passesHeld,
  readEditions,
  seasonOnChain,
} from "@lingxi/chain";
import { nextWorldSeason, worldSeasonAt } from "@lingxi/game";
import { accountOf, connectWallet } from "./chainHelpers";
import { deployment, publicClient, walletAddress } from "./network";
import { now } from "./gameClock";
import { PASS_WALLET_KEY, askPieces } from "./passesHere";
import { saveWrite } from "./saveRuntime";

const passDeployment = (): PassDeployment | undefined => deployment as PassDeployment | undefined;

interface PassState {
  editions: PassEdition[] | null;
  /** the world's season by the contract's clock at the latest block; null before it is read */
  season: PassSeason | null;
  state: "idle" | "reading" | "ok" | "error";
  /** the wallet checked or bought with here (lower case) */
  wallet: string | null;
  /** seasons each wallet (lower case) holds the pass of */
  held: Record<string, PassSeason[]>;
}

export const usePasses = create<PassState>(() => ({
  editions: null,
  season: null,
  state: "idle",
  wallet: null,
  held: {},
}));

/** Read the editions and the season by the contract's clock. Keeps the last reading when X Layer cannot answer. */
export async function readPasses(): Promise<PassEdition[] | null> {
  const d = passDeployment();
  if (!d?.seasonPass) return null;
  usePasses.setState((s) => ({ state: s.editions ? s.state : "reading" }));
  try {
    const [editions, season] = await Promise.all([readEditions(publicClient, d), seasonOnChain(publicClient, d)]);
    usePasses.setState({ editions, season, state: "ok" });
    return editions;
  } catch {
    usePasses.setState({ state: "error" });
    return null;
  }
}

/** The edition of the season on now, by the contract's clock once read, else by the game's (they are held equal). */
export function editionNow(editions: readonly PassEdition[], season: PassSeason | null): PassEdition | null {
  const on = season ?? (worldSeasonAt(now()).id as PassSeason);
  return editions.find((e) => e.season === on) ?? null;
}

/** When a season's pass is next on sale (ms): the start of the next time the world turns to it. */
export function nextOnSale(season: PassSeason, at = now()): number {
  let next = nextWorldSeason(at);
  for (let i = 0; i < 4 && next.season.id !== season; i++) next = nextWorldSeason(next.at);
  return next.at;
}

/** When the season on now turns to the next (ms): the last moment its pass is sold this time round. */
export const seasonTurns = (at = now()): number => nextWorldSeason(at).at;

const remember = (wallet: string) => {
  try {
    saveWrite(PASS_WALLET_KEY, wallet.toLowerCase());
  } catch {
    // private mode: remembered for this visit only
  }
};

/** Read the seasons a wallet holds the pass of (nothing is signed). */
export async function readHeld(wallet: string): Promise<PassSeason[] | null> {
  const d = passDeployment();
  if (!d?.seasonPass || !isAddress(wallet)) return null;
  try {
    const seasons = await passesHeld(publicClient, d, wallet as Address);
    usePasses.setState((s) => ({ held: { ...s.held, [wallet.toLowerCase()]: seasons } }));
    return seasons;
  } catch {
    return null;
  }
}

/** Ask the wallet for its address only and read its passes; it is then read with the pets' wallets for the pieces. */
export async function checkPassWallet(): Promise<{ wallet: string; seasons: PassSeason[] }> {
  const who = (await walletAddress()).toLowerCase();
  usePasses.setState({ wallet: who });
  remember(who);
  const seasons = await readHeld(who);
  if (!seasons) throw new Error("unread");
  askPieces(who);
  return { wallet: who, seasons };
}

/**
 * Buy an edition's pass for `to` (null: the wallet that opens) at the price on screen. The wallet opens on X Layer; the
 * edition, the season and what `to` already holds are read again, so a moved price, a season that has turned or a pass
 * already held is said before anything is signed. Returns the transaction and who holds the pass.
 */
export async function buySeasonPass(
  edition: number,
  shownPrice: bigint,
  to: string | null,
  onStep: (s: "wallet" | "confirm") => void,
): Promise<{ tx: string; to: string; self: boolean }> {
  const d = passDeployment();
  if (!d?.seasonPass) throw new Error("failed");
  if (to !== null && !isAddress(to)) throw new Error("badAddress");
  onStep("wallet");
  const wallet = await connectWallet();
  const who = accountOf(wallet).address.toLowerCase();
  usePasses.setState({ wallet: who });
  const receiver = (to ?? who).toLowerCase() as Address;
  const self = receiver === who;
  if (self) remember(who);
  const [editions, season, held] = await Promise.all([
    readEditions(publicClient, d),
    seasonOnChain(publicClient, d),
    passesHeld(publicClient, d, receiver),
  ]);
  usePasses.setState((s) => ({ editions, season, state: "ok", held: { ...s.held, [receiver]: held } }));
  const e = editions.find((x) => x.id === edition);
  if (!e) throw new Error("NoEdition()");
  if (e.price !== shownPrice) throw new Error("PriceMoved()");
  if (season !== e.season) throw new Error("NotInSeason()");
  if (held.includes(e.season)) throw new Error("AlreadyOwned()");
  onStep("confirm");
  const tx = await buyPass(publicClient, wallet, d, edition, receiver, e.price);
  void readPasses();
  await readHeld(receiver);
  // the pieces arrive in the wardrobe, the home and the courtyard when it was bought for this player's wallet
  if (self) askPieces(who);
  return { tx, to: receiver, self };
}

/** How long a pass purchase X Layer has not confirmed yet is followed after the card has said so (HB8-18). */
const FOLLOW_MS = 10 * 60_000;

/**
 * A pass purchase sent and not confirmed yet (StillPending, HB8-18), followed until X Layer confirms it: whether it was
 * bought. The passes `to` holds are read again either way, and the pieces asked for when it was this player's own.
 */
export async function followPassPurchase(tx: string, to: string, self: boolean): Promise<boolean> {
  try {
    const r = await paidReceipt(publicClient, tx as `0x${string}`, "pass", { waitMs: FOLLOW_MS });
    if (r.status === "success" && self) askPieces(to);
    return r.status === "success";
  } catch {
    return false;
  } finally {
    void readPasses();
    await readHeld(to);
  }
}

/**
 * What the wallets hold of the passes: the seasons whose pass they hold (the courtyards) and the pieces they hold a copy
 * of (all five of each edition, by the art's ids), read in one call from the BEM market. Null when X Layer cannot answer.
 */
export async function passHoldings(
  wallets: readonly Address[],
): Promise<{ seasons: PassSeason[]; pieces: string[] } | null> {
  const d = passDeployment();
  if (!d?.seasonPass || wallets.length === 0) return { seasons: [], pieces: [] };
  try {
    const seasons = new Set<PassSeason>();
    for (const w of wallets) for (const s of (await readHeld(w)) ?? []) seasons.add(s);
    const ids = Object.values(d.seasonItems ?? {}).flatMap((pieces) =>
      Object.entries(pieces ?? {}).map(([piece, id]) => [piece, BigInt(id)] as const),
    );
    const pieces = new Set<string>();
    if (d.outfitMarketV2 && ids.length) {
      const balances = (await publicClient.readContract({
        address: d.outfitMarketV2 as Address,
        abi: outfitMarketV2Abi,
        functionName: "balanceOfBatch",
        args: [wallets.flatMap((w) => ids.map(() => w)), wallets.flatMap(() => ids.map(([, id]) => id))],
      })) as readonly bigint[];
      balances.forEach((b, i) => {
        const piece = ids[i % ids.length];
        if (b > 0n && piece) pieces.add(piece[0]);
      });
    }
    return { seasons: [...seasons], pieces: [...pieces] };
  } catch {
    return null;
  }
}
