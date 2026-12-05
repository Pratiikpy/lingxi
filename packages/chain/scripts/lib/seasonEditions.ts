/**
 * What each season's pass contains on chain, and which seasons the deployed SeasonPass still lacks (plan 47 A4,
 * BUILD-STATUS 403). Pure, so the deploy scripts and their tests share one answer.
 *
 * A season's edition is five item kinds on the BEM market in the contract's order: head, face, held, then the two
 * home pieces, by the art package's ids (packages/art/src/season.ts). The deployment record keeps each added season's
 * item ids under `seasonItems`; the chain keeps one edition per season, for good.
 */

import { type Address, parseEther } from "viem";
import { SEASON_DECOR, SEASON_SET_OF, SEASON_WEARABLES } from "@lingxi/art";
import { PASS_SEASONS, type PassSeason } from "../../src/seasonPass";

/** Plan 47's terms (A2, D5, D7). */
export const PASS_TERMS = {
  price: parseEther("0.1"),
  /** copies each item kind may ever have, and the pass's grant: the market's own ceiling */
  copies: 100_000,
  treasury: "0x83240ae16af4c76637d51ab0ef2a42a8df776361" as Address,
};

const SLOT_ORDER = ["head", "face", "held"] as const;

/** A season's five pieces in the contract's order, read from the art package. */
export function editionPieces(season: PassSeason): readonly string[] {
  const set = SEASON_SET_OF[season];
  const wear = SLOT_ORDER.map((slot) => {
    const w = SEASON_WEARABLES.find((x) => x.set === set && x.slot === slot);
    if (!w) throw new Error(`the ${season} set has no ${slot} piece in the art package`);
    return w.id;
  });
  const home = SEASON_DECOR.filter((d) => d.set === set).map((d) => d.id);
  if (home.length !== 2) throw new Error(`the ${season} set has ${home.length} home pieces, not 2`);
  return [...wear, ...home];
}

/** Every season's edition, in the contract's season order. */
export const ALL_EDITIONS: Readonly<Record<PassSeason, readonly string[]>> = Object.fromEntries(
  PASS_SEASONS.map((s) => [s, editionPieces(s)]),
) as Record<PassSeason, readonly string[]>;

/** The longest item name the market keeps (OutfitMarketV2 MAX_NAME). */
export const MAX_ITEM_NAME = 32;

/** A piece's English name, as the market keeps it. */
export function pieceName(id: string): string {
  const piece = SEASON_WEARABLES.find((w) => w.id === id) ?? SEASON_DECOR.find((x) => x.id === id);
  if (!piece) throw new Error(`no season piece ${id} in the art package`);
  if (Buffer.byteLength(piece.name.en) > MAX_ITEM_NAME)
    throw new Error(`${id}'s name is longer than the market allows`);
  return piece.name.en;
}

export type SeasonItems = Partial<Record<PassSeason, Record<string, number>>>;

/**
 * The seasons to add: those asked for (all four when none are named) that the chain has no edition for. Refuses, with
 * the reason, anything that would leave the record and the chain disagreeing: a season on chain the record lacks (or
 * the reverse), a season asked for twice or not a season, or one asked for that is already on chain.
 */
export function seasonsToAdd(
  onChain: readonly PassSeason[],
  recorded: SeasonItems,
  asked?: readonly string[],
): PassSeason[] {
  for (const s of onChain)
    if (!recorded[s]) throw new Error(`the ${s} edition is on chain but not in the deployment record`);
  for (const s of Object.keys(recorded) as PassSeason[])
    if (!onChain.includes(s)) throw new Error(`the record lists ${s}'s items but the chain has no ${s} edition`);
  if (new Set(onChain).size !== onChain.length) throw new Error("the chain lists a season twice");
  if (asked) {
    if (new Set(asked).size !== asked.length) throw new Error("a season is named twice");
    for (const s of asked) {
      if (!(PASS_SEASONS as readonly string[]).includes(s)) throw new Error(`${s} is not a season`);
      if (onChain.includes(s as PassSeason)) throw new Error(`the ${s} edition is already on chain`);
    }
  }
  const want = asked ?? PASS_SEASONS;
  return PASS_SEASONS.filter((s) => want.includes(s) && !onChain.includes(s));
}

/** The record after adding seasons: the earlier seasons' ids kept exactly, the new ones beside them. */
export function withSeasons(recorded: SeasonItems, added: SeasonItems): SeasonItems {
  for (const s of Object.keys(added)) if (recorded[s as PassSeason]) throw new Error(`${s} is already recorded`);
  const out: SeasonItems = {};
  for (const s of PASS_SEASONS) {
    const items = recorded[s] ?? added[s];
    if (items) out[s] = items;
  }
  return out;
}
