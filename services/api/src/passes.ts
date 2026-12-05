/**
 * The season pass and the growing-up keepsakes as the server reads them (plan 47, A4 and A5): which of a pass's pieces a
 * home's wallets hold, which courtyard a visitor is shown, and how many keepsakes were made for each day. Everything is
 * read from X Layer; before a contract is in the deployment record, every reader answers as if nothing were held.
 */

import type { Address, PublicClient } from "viem";
import { KEEPSAKE_FRAMES, SEASON_DECOR } from "@lingxi/art";
import {
  KEEPSAKE_DAYS,
  type KeepsakeDay,
  PASS_SEASONS,
  type PassDeployment,
  type PassSeason,
  keepsakesAbi,
  outfitMarketV2Abi,
  readEditions,
  seasonPassAbi,
} from "@lingxi/chain";
import { DECOR_BY_ID } from "@lingxi/world";

/** The season passes' home pieces (packages/art season.ts): placed at home like any piece, shown only while held. */
export const SEASON_HOME_PIECES: ReadonlySet<string> = new Set(SEASON_DECOR.map((d) => d.id));

/**
 * The keepsakes' frames (packages/art season.ts, plan 47 A5): placed at home like any piece, shown to visitors only with
 * a keepsake the chain vouches for (homes.ts `visible`).
 */
export const KEEPSAKE_FRAME_PIECES: ReadonlySet<string> = new Set(KEEPSAKE_FRAMES.map((f) => f.id));

/** Whether a home piece is an item on X Layer, shown to visitors only while a linked wallet holds it. */
export const isChainPiece = (id: string): boolean =>
  !!DECOR_BY_ID[id]?.chain || SEASON_HOME_PIECES.has(id) || KEEPSAKE_FRAME_PIECES.has(id);

/** A season's name as the pass and the courtyard know it, or null for anything else. */
export const passSeason = (v: unknown): PassSeason | null =>
  typeof v === "string" && (PASS_SEASONS as readonly string[]).includes(v) ? (v as PassSeason) : null;

/**
 * Which of the season passes' pieces (all five of each edition, by the art's piece ids) any of these wallets holds at
 * least one copy of, read in one call from the BEM market. Empty before the pass is deployed.
 */
export async function seasonPiecesHeld(
  pub: PublicClient,
  d: PassDeployment,
  wallets: readonly Address[],
): Promise<string[]> {
  const market = d.outfitMarketV2;
  const ids = Object.values(d.seasonItems ?? {}).flatMap((pieces) =>
    Object.entries(pieces ?? {}).map(([piece, id]) => [piece, BigInt(id)] as const),
  );
  if (!d.seasonPass || !market || ids.length === 0 || wallets.length === 0) return [];
  const balances = (await pub.readContract({
    address: market,
    abi: outfitMarketV2Abi,
    functionName: "balanceOfBatch",
    args: [wallets.flatMap((w) => ids.map(() => w)), wallets.flatMap(() => ids.map(([, id]) => id))],
  })) as readonly bigint[];
  const held = new Set<string>();
  balances.forEach((b, i) => {
    const piece = ids[i % ids.length];
    if (b > 0n && piece) held.add(piece[0]);
  });
  return [...held];
}

/**
 * The seasons whose pass any of these wallets holds, in season order: the editions read once, then every wallet's
 * passes in one multicall. Empty before the pass is deployed.
 */
export async function seasonsHeld(
  pub: PublicClient,
  d: PassDeployment,
  wallets: readonly Address[],
): Promise<PassSeason[]> {
  const pass = d.seasonPass;
  if (!pass || wallets.length === 0) return [];
  const editions = await readEditions(pub, d);
  if (editions.length === 0) return [];
  const has = (await pub.multicall({
    allowFailure: false,
    contracts: wallets.map((w) => ({
      address: pass,
      abi: seasonPassAbi,
      functionName: "passesOf" as const,
      args: [w] as const,
    })),
  })) as ReadonlyArray<readonly boolean[]>;
  const held = new Set(editions.filter((_, i) => has.some((h) => h[i] === true)).map((e) => e.season));
  return PASS_SEASONS.filter((s) => held.has(s));
}

/**
 * The courtyard a visitor is shown: the dress the host chose while a linked wallet holds that season's pass, else the
 * first season held (the first pass opens the courtyard), else none.
 */
export function courtyardShown(chosen: PassSeason | null, passes: readonly PassSeason[]): PassSeason | null {
  if (chosen && passes.includes(chosen)) return chosen;
  return PASS_SEASONS.find((s) => passes.includes(s)) ?? null;
}

/** Keepsakes read at most this many at once. */
const PAGES_PER_READ = 200;

/**
 * Keepsakes made for each day, from the contract itself: `nextId` says how many were made, and each keepsake's page
 * says its day. A page never changes once made, so each is read once and remembered; a refresh reads only the new ones.
 */
export function createKeepsakeTally(pub: PublicClient, keepsakes: Address) {
  const dayOf: number[] = [];
  let reading: Promise<Record<KeepsakeDay, number>> | null = null;
  const count = async (): Promise<Record<KeepsakeDay, number>> => {
    const made = Number(await pub.readContract({ address: keepsakes, abi: keepsakesAbi, functionName: "nextId" })) - 1;
    while (dayOf.length < made) {
      const from = dayOf.length + 1;
      const ids = Array.from({ length: Math.min(PAGES_PER_READ, made - dayOf.length) }, (_, i) => BigInt(from + i));
      const pages = await pub.multicall({
        allowFailure: false,
        contracts: ids.map((id) => ({
          address: keepsakes,
          abi: keepsakesAbi,
          functionName: "page" as const,
          args: [id] as const,
        })),
      });
      for (const p of pages) dayOf.push(Number((p as { day: number }).day));
    }
    const out = Object.fromEntries(KEEPSAKE_DAYS.map((d) => [d, 0])) as Record<KeepsakeDay, number>;
    for (const d of dayOf) if (d in out) out[d as KeepsakeDay]++;
    return out;
  };
  return {
    /** keepsakes made per day (30, 100, 365); one read at a time, whoever asks */
    count: () => (reading ??= count().finally(() => (reading = null))),
  };
}
export type KeepsakeTally = ReturnType<typeof createKeepsakeTally>;

/** A keepsake's token id as the game sends it: a whole number from 1, in decimal. */
export const KEEPSAKE_ID = /^[1-9][0-9]{0,19}$/;

/** The day a keepsake frame is of (`frame-30`, `frame-100`, `frame-365`), or null for any other piece. */
export function frameDay(id: string): KeepsakeDay | null {
  const m = /^frame-(30|100|365)$/.exec(id);
  return m ? (Number(m[1]) as KeepsakeDay) : null;
}

/** What the chain says of one keepsake: who holds it (whoever made it, since it cannot move) and its day. */
export interface KeepsakeFact {
  owner: Address;
  day: number;
}

/**
 * Who holds each keepsake and its day, in one multicall: `ownerOf` and `page` for each. A keepsake that does not exist
 * answers null (both reads revert); a chain that cannot be read throws, so nothing is vouched for on a guess.
 */
export async function keepsakeFacts(
  pub: PublicClient,
  keepsakes: Address,
  ids: readonly bigint[],
): Promise<Array<KeepsakeFact | null>> {
  if (ids.length === 0) return [];
  const got = await pub.multicall({
    allowFailure: true,
    contracts: ids.flatMap((id) => [
      { address: keepsakes, abi: keepsakesAbi, functionName: "ownerOf" as const, args: [id] as const },
      { address: keepsakes, abi: keepsakesAbi, functionName: "page" as const, args: [id] as const },
    ]),
  });
  return ids.map((_, i) => {
    const owner = got[2 * i];
    const page = got[2 * i + 1];
    if (owner?.status !== "success" || page?.status !== "success") return null;
    return { owner: owner.result as Address, day: Number((page.result as { day: number }).day) };
  });
}
