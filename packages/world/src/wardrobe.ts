/**
 * The wardrobe (PRD S4, W6, M3): outfits are cosmetic only, never stats. Pieces
 * are sewn at the workbench from things found on walks and in the garden, a few
 * are sold at the Corner Shop, and the champion's laurel comes only from
 * winning a weekly season. Each pet wears its own outfit; a full set of one
 * theme earns a title. The workbench also builds furniture for the home.
 */

import { DECOR_BY_ID } from "./decor";
import type { WorldResult, WorldState } from "./world";
import { bumpAll } from "./tally";

export const WEAR_SLOTS = ["head", "face", "held"] as const;
export type WearSlot = (typeof WEAR_SLOTS)[number];

/** what each piece is, by the ids @lingxi/art draws */
export const PIECES: Readonly<Record<string, { slot: WearSlot; set: string }>> = {
  sunhat: { slot: "head", set: "picnic" },
  beanie: { slot: "head", set: "winter" },
  crown: { slot: "head", set: "royal" },
  bow: { slot: "head", set: "picnic" },
  laurel: { slot: "head", set: "champion" },
  // row M: the miner's lamp, given to a wallet that has mined FAB; its glow follows the wallet's mining
  lamp: { slot: "head", set: "miner" },
  glasses: { slot: "face", set: "scholar" },
  shades: { slot: "face", set: "royal" },
  hearts: { slot: "face", set: "picnic" },
  balloon: { slot: "held", set: "picnic" },
  flag: { slot: "held", set: "winter" },
  lantern: { slot: "held", set: "royal" },
  sunflower: { slot: "held", set: "scholar" },
  // keepsakes from the story quests (plan 4.2): only given, never sold or sewn
  charm: { slot: "head", set: "story" },
  ribbon: { slot: "head", set: "story" },
  ranger: { slot: "head", set: "story" },
  nurse: { slot: "head", set: "story" },
  headband: { slot: "head", set: "story" },
  dream: { slot: "head", set: "story" },
  goggles: { slot: "face", set: "story" },
  net: { slot: "held", set: "story" },
  whistle: { slot: "held", set: "story" },
  seal: { slot: "held", set: "story" },
  // Builders' Lane pieces a player can be given (drawn in @lingxi/art builders.ts)
  "b:lamps13": { slot: "head", set: "lane" },
  "b:telescope": { slot: "held", set: "lane" },
  "b:hardhat": { slot: "head", set: "lane" },
  "b:handheld": { slot: "held", set: "lane" },
  // limited outfits on X Layer (plan 4.9): held in a wallet, bought for BEM at the item shop, never sewn or sold for coins
  "nand-crown": { slot: "head", set: "drop" },
  "probe-visor": { slot: "face", set: "drop" },
  "wafer-wand": { slot: "held", set: "drop" },
};

/** The limited outfits (plan 4.9): item kinds on the BEM market, made only by the item shop, a fixed number each. */
export const CHAIN_WEAR: ReadonlyArray<{ id: string; supply: number }> = [
  { id: "nand-crown", supply: 300 },
  { id: "probe-visor", supply: 300 },
  { id: "wafer-wand", supply: 300 },
];
const CHAIN_WEAR_IDS = new Set(CHAIN_WEAR.map((p) => p.id));

/**
 * Pieces that come with a season pass (plan 47 A4), drawn in @lingxi/art season.ts: an outfit set of three for each
 * season, whose set titles the art names (SEASON_SETS); and the 长命锁 that goes with a pet's 百日 keepsake (A5). Each
 * is held on X Layer (the passes' pieces as item copies on the BEM market, the lock by holding the keepsake), worn
 * while a wallet holds it, and never sewn, sold for coins or counted among the wardrobe's own pieces (PIECES).
 */
export const PASS_PIECES: Readonly<Record<string, { slot: WearSlot; set: string }>> = {
  "blossom-wreath": { slot: "head", set: "blossom-watcher" },
  "petal-nose": { slot: "face", set: "blossom-watcher" },
  pinwheel: { slot: "held", set: "blossom-watcher" },
  "lantern-hat": { slot: "head", set: "lantern-bearer" },
  "firefly-blush": { slot: "face", set: "lantern-bearer" },
  "rabbit-lantern": { slot: "held", set: "lantern-bearer" },
  "straw-hat": { slot: "head", set: "harvest-hand" },
  "wheat-sprig": { slot: "face", set: "harvest-hand" },
  "apple-basket": { slot: "held", set: "harvest-hand" },
  earmuffs: { slot: "head", set: "snow-walker" },
  "red-nose": { slot: "face", set: "snow-walker" },
  "candied-haws": { slot: "held", set: "snow-walker" },
  "longevity-lock": { slot: "face", set: "keepsake" },
};

/** What a piece is, the wardrobe's own or a pass's; undefined for anything else. */
export const pieceOf = (id: string): { slot: WearSlot; set: string } | undefined =>
  Object.hasOwn(PIECES, id) ? PIECES[id] : Object.hasOwn(PASS_PIECES, id) ? PASS_PIECES[id] : undefined;

/** A piece held on X Layer: a limited outfit (plan 4.9), a season pass's piece or the keepsakes' lock (plan 47). */
export const isChainWear = (id: string): boolean => CHAIN_WEAR_IDS.has(id) || Object.hasOwn(PASS_PIECES, id);

/**
 * What the wallets hold on chain, read again: limited pieces sold or sent away come off every pet that wore them,
 * new ones can be worn. Only on-chain pieces are taken from the list.
 */
export function syncChainWear(w: WorldState, held: readonly string[]): WorldState {
  const wd = wardrobe(w);
  const chainHeld = [...new Set(held.filter(isChainWear))].sort();
  const worn: typeof wd.worn = {};
  let changed = JSON.stringify(wd.chainHeld ?? []) !== JSON.stringify(chainHeld);
  for (const [pet, outfit] of Object.entries(wd.worn)) {
    const kept = Object.fromEntries(
      Object.entries(outfit).filter(([, id]) => !id || !isChainWear(id) || chainHeld.includes(id)),
    );
    if (Object.keys(kept).length !== Object.keys(outfit).length) changed = true;
    worn[pet] = kept;
  }
  return changed ? { ...w, wardrobe: { ...wd, worn, chainHeld } } : w;
}

export interface MakeRecipe {
  id: string;
  kind: "outfit" | "furniture";
  ins: Array<{ item: number; amount: number }>;
}

/** Sewing and building at the workbench. Furniture ids are decor ids. */
export const MAKE_RECIPES: readonly MakeRecipe[] = [
  {
    id: "sunhat",
    kind: "outfit",
    ins: [
      { item: 1016, amount: 2 },
      { item: 1001, amount: 1 },
    ],
  },
  {
    id: "beanie",
    kind: "outfit",
    ins: [
      { item: 1012, amount: 2 },
      { item: 1002, amount: 1 },
    ],
  },
  {
    id: "bow",
    kind: "outfit",
    ins: [
      { item: 1011, amount: 2 },
      { item: 1003, amount: 1 },
    ],
  },
  {
    id: "crown",
    kind: "outfit",
    ins: [
      { item: 1007, amount: 1 },
      { item: 1005, amount: 2 },
    ],
  },
  {
    id: "glasses",
    kind: "outfit",
    ins: [
      { item: 1006, amount: 1 },
      { item: 1005, amount: 1 },
    ],
  },
  {
    id: "shades",
    kind: "outfit",
    ins: [
      { item: 1006, amount: 1 },
      { item: 1010, amount: 1 },
    ],
  },
  { id: "hearts", kind: "outfit", ins: [{ item: 1014, amount: 2 }] },
  {
    id: "balloon",
    kind: "outfit",
    ins: [
      { item: 1003, amount: 1 },
      { item: 1001, amount: 1 },
    ],
  },
  {
    id: "flag",
    kind: "outfit",
    ins: [
      { item: 1001, amount: 2 },
      { item: 1012, amount: 1 },
    ],
  },
  {
    id: "lantern",
    kind: "outfit",
    ins: [
      { item: 1004, amount: 1 },
      { item: 1013, amount: 1 },
    ],
  },
  {
    id: "sunflower",
    kind: "outfit",
    ins: [
      { item: 1011, amount: 1 },
      { item: 1004, amount: 1 },
    ],
  },
  {
    id: "books",
    kind: "furniture",
    ins: [
      { item: 1016, amount: 3 },
      { item: 1001, amount: 2 },
    ],
  },
  {
    id: "mushroom",
    kind: "furniture",
    ins: [
      { item: 1013, amount: 2 },
      { item: 1002, amount: 2 },
    ],
  },
  {
    id: "lantern",
    kind: "furniture",
    ins: [
      { item: 1003, amount: 1 },
      { item: 1001, amount: 3 },
    ],
  },
];

/** pieces the Corner Shop sells, for coins */
export const PIECE_PRICES: Readonly<Record<string, number>> = { bow: 40, balloon: 25, hearts: 20 };

export type Outfit = Partial<Record<WearSlot, string>>;

export const ownedPieces = (w: WorldState): string[] => w.wardrobe?.owned ?? [];
/** A pet wearing nothing: one shared value, so what is drawn from an outfit is not drawn again for an empty one. */
const NOTHING_WORN: Outfit = Object.freeze({});
export const outfitOf = (w: WorldState, petKey: string): Outfit => w.wardrobe?.worn[petKey] ?? NOTHING_WORN;

const wardrobe = (w: WorldState) => w.wardrobe ?? { owned: [], worn: {} };
const bagAdd = (bag: Record<number, number>, item: number, n: number) => {
  const next = { ...bag, [item]: (bag[item] ?? 0) + n };
  if (next[item]! <= 0) delete next[item];
  return next;
};

/** Sew a piece or build a piece of furniture from materials in the bag. */
export function make(w: WorldState, kind: MakeRecipe["kind"], id: string): WorldResult {
  const r = MAKE_RECIPES.find((x) => x.kind === kind && x.id === id);
  if (!r) return { ok: false, reason: "noRecipe" };
  if (!r.ins.every((x) => (w.bag[x.item] ?? 0) >= x.amount)) return { ok: false, reason: "missing" };
  let bag = w.bag;
  for (const x of r.ins) bag = bagAdd(bag, x.item, -x.amount);
  if (kind === "outfit") {
    const wd = wardrobe(w);
    if (wd.owned.includes(id)) return { ok: false, reason: "owned" };
    return {
      ok: true,
      world: bumpAll({ ...w, bag, wardrobe: { ...wd, owned: [...wd.owned, id] }, crafted: w.crafted + 1 }, [
        ["CRAFT", 0, 1],
        ["MAKE", id, 1],
      ]),
    };
  }
  if (!DECOR_BY_ID[id]) return { ok: false, reason: "noRecipe" };
  const d = w.decor ?? { owned: [], placed: [] };
  if (d.owned.includes(id)) return { ok: false, reason: "owned" };
  return {
    ok: true,
    world: bumpAll({ ...w, bag, decor: { ...d, owned: [...d.owned, id] }, crafted: w.crafted + 1 }, [
      ["CRAFT", 0, 1],
      ["MAKE", id, 1],
    ]),
  };
}

export const CORNER_SHOP = 4;

export function buyPiece(w: WorldState, id: string): WorldResult {
  const price = PIECE_PRICES[id];
  if (price === undefined || w.room !== CORNER_SHOP) return { ok: false, reason: "notSold" };
  const wd = wardrobe(w);
  if (wd.owned.includes(id)) return { ok: false, reason: "owned" };
  if (w.coins < price) return { ok: false, reason: "coins" };
  return {
    ok: true,
    world: bumpAll({ ...w, coins: w.coins - price, wardrobe: { ...wd, owned: [...wd.owned, id] } }, [
      ["BUY", 0, 1],
      ["COINS_SPENT", 0, price],
    ]),
  };
}

/** Puts a piece on (or, with null, takes the slot's piece off) for one pet. */
/** The id of a piece a player drew or bought on a market, as opposed to one of Lingxi's own pieces. */
const PLAYER_PIECE = /^(u|c2?):[0-9a-z]{1,20}$/;

export function wear(w: WorldState, petKey: string, slot: WearSlot, id: string | null): WorldResult {
  const wd = wardrobe(w);
  // a player-made piece ("u:" drawn on this device, "c:" a copy from the OKB market, "c2:" from the BEM market) is
  // checked by the game, which knows the designs and which copies this player holds
  if (id !== null && !PLAYER_PIECE.test(id)) {
    const p = pieceOf(id);
    if (!p || p.slot !== slot) return { ok: false, reason: "wrongSlot" };
    if (!wd.owned.includes(id) && !(isChainWear(id) && (wd.chainHeld ?? []).includes(id)))
      return { ok: false, reason: "notOwned" };
  }
  const current = { ...(wd.worn[petKey] ?? {}) };
  if (id === null) delete current[slot];
  else current[slot] = id;
  return { ok: true, world: { ...w, wardrobe: { ...wd, worn: { ...wd.worn, [petKey]: current } } } };
}

/** The miner's lamp, given once to a player whose wallet has mined FAB with FabX (row M). */
export function giveLamp(w: WorldState): WorldState {
  const wd = wardrobe(w);
  return wd.owned.includes("lamp") ? w : { ...w, wardrobe: { ...wd, owned: [...wd.owned, "lamp"] } };
}

/** The champion's laurel, given once to a season's winner on this device. */
export function giveLaurel(w: WorldState): WorldState {
  const wd = wardrobe(w);
  return wd.owned.includes("laurel") ? w : { ...w, wardrobe: { ...wd, owned: [...wd.owned, "laurel"] } };
}

/** The slots a theme has pieces for (Winter walk has no face piece, Scholar no hat). */
const slotsOf = (set: string): Set<WearSlot> =>
  new Set([...Object.values(PIECES), ...Object.values(PASS_PIECES)].filter((p) => p.set === set).map((p) => p.slot));

/**
 * The set an outfit completes: the outfit is wholly one theme, a piece of it in every slot that theme has and nothing
 * else worn. A theme with no piece for a slot leaves that slot empty (P6: asking for a piece in all three slots meant
 * Winter walk and Scholar, two pieces each, could never give their titles).
 */
export function setOf(outfit: Outfit): string | null {
  const worn = WEAR_SLOTS.filter((s) => outfit[s]);
  const sets = worn.map((s) => pieceOf(outfit[s]!)?.set);
  const set = sets[0];
  if (!set || sets.some((x) => x !== set)) return null;
  const has = slotsOf(set);
  return WEAR_SLOTS.every((s) => has.has(s) === worn.includes(s)) ? set : null;
}
