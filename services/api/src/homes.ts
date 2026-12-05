/**
 * What visitors see of a home, checked against X Layer (plan 4.9). A home's device may link wallets to it by
 * signing one message with each (no transaction, no cost). The server then shows a home's on-chain pieces only while
 * a linked wallet holds them, lets it show 12 pieces plus 4 for each room pack its linked wallets hold, and gives a
 * pet's name its colour, and the pet its founder number, only while a linked wallet owns that pet. A home with no
 * linked wallet shows its game pieces, up to 12, as it always did. Chain readings are cached briefly; when X Layer
 * cannot be read, the last good reading stands, and with none the home shows only what needs no chain.
 *
 * A74: linking costs only a free signature, so the store remembers when each home was last seen (linked, or its owner
 * in a room) and, when full, lets go of the home seen longest ago rather than refusing every new home for good. A home
 * let go keeps nothing the chain does not: its wallets can link it again with the same signature.
 */

import { type Address, type Hex, getAddress, isAddress, recoverMessageAddress } from "viem";
import { MAX_PACKS, MAX_PLACED, ROOM_PER_PACK, homeLinkMessage } from "@lingxi/world";
import type { PassSeason } from "@lingxi/chain";
import { KEEPSAKE_ID, type KeepsakeFact, frameDay, isChainPiece } from "./passes";
import { RateLimiter } from "./limit";
import type { Placed } from "./decor";
import { hasStore, readStore, saveJson } from "./durable";

export { homeLinkMessage };
export const MAX_LINKED = 4;
/** Homes with linked wallets the server keeps, in all. */
export const MAX_LINKED_HOMES = 50_000;
/**
 * Entries in each of the two chain-read caches, and players whose colour reads are counted (P10): 5,000 each, about
 * 190 bytes an entry, so 2.8 MB for the three where 20,000 held 11 MB. A reading let go is read from the chain again; the
 * visitor's limit on uncached views (A81) and the player's on colours (A52) still bound how often.
 */
export const CACHE_ENTRIES = 5_000;
const CACHE_MS = 60_000;
/** Uncached home views a visitor may cause a minute: each is two reads of X Layer (A81). */
const VIEWS_PER_MINUTE = 20;
/** Distinct pets a player may have name colours read for in an hour: each is two reads of X Layer (A52). */
const COLOUR_PETS_PER_HOUR = 12;
/** Remembers `value` under `key`, forgetting the oldest entry once the cache holds `most`. */
const remember = <V>(cache: Map<string, V>, key: string, value: V, most: number) => {
  cache.delete(key);
  if (cache.size >= most) cache.delete(cache.keys().next().value!);
  cache.set(key, value);
};
/** A fresh colour reading (after the player changed it on chain) is taken at most this often per pet. */
const FRESH_MS = 5_000;
const OWNER_ID = /^[a-z0-9]{6,32}$/;
const SAVE_DELAY_MS = 2_000;

export interface HomeChain {
  /** the most room packs any of these wallets holds */
  roomPacks: (wallets: readonly Address[]) => Promise<number>;
  /** the on-chain decorations any of these wallets holds, by the game's piece id (the shop's and the passes' pieces) */
  piecesHeld: (wallets: readonly Address[]) => Promise<string[]>;
  /** the seasons whose pass any of these wallets holds (plan 47, A4); absent before the pass is deployed */
  passesHeld?: (wallets: readonly Address[]) => Promise<PassSeason[]>;
  ownerOf: (petId: bigint) => Promise<Address>;
  nameColour: (petId: bigint) => Promise<number>;
  /** the pet's founder number on FounderEggs (0 = none); absent before the founder eggs are deployed */
  founderNumber?: (petId: bigint) => Promise<number>;
  /**
   * who holds each keepsake and its day (plan 47, A5), null for one that does not exist; throws when X Layer cannot be
   * read. Absent before the keepsakes are deployed.
   */
  keepsakes?: (ids: readonly bigint[]) => Promise<Array<KeepsakeFact | null>>;
}

export interface HomeView {
  capacity: number;
  held: string[];
  /** the seasons whose pass a linked wallet holds: the courtyards a visitor may be shown */
  passes: PassSeason[];
}

const BARE: HomeView = { capacity: MAX_PLACED, held: [], passes: [] };

/**
 * A home's pieces as visitors see them: on-chain pieces (the shop's, the goals' keepsakes and the season passes') only
 * while held, then at most the home's capacity. A keepsake's frame shows only with the keepsake it names, and only
 * when `frames` (keepsakes a linked wallet holds, by token id, with their day: Homes.keepsakesVouched) says that
 * keepsake is the frame's day; whatever else a frame claims, it is left out.
 */
export function visible(
  placed: Placed,
  view: Pick<HomeView, "capacity" | "held">,
  frames: ReadonlyMap<string, number> = new Map(),
): Placed {
  const shown = (p: Placed[number]): boolean => {
    const day = frameDay(p.id);
    if (day !== null) return !!p.keepsake && frames.get(p.keepsake) === day;
    return !isChainPiece(p.id) || view.held.includes(p.id);
  };
  return placed.filter(shown).slice(0, view.capacity);
}

/** The most keepsakes one home's pieces can name: a frame for each of the three days, in the home and the courtyard. */
const MOST_FRAMES = 6;

export interface Homes {
  wallets: (owner: string) => Address[];
  link: (
    owner: string,
    wallet: unknown,
    signature: unknown,
  ) => Promise<
    { ok: true; wallets: Address[] } | { ok: false; reason: "invalid" | "signature" | "full" | "serverFull" }
  >;
  unlink: (owner: string, wallet: unknown) => { ok: true; wallets: Address[] } | { ok: false; reason: "invalid" };
  /** what visitors see of `owner`'s home; `who`, the visitor, may cause only so many uncached reads a minute (A81) */
  view: (owner: string, who?: string) => Promise<HomeView>;
  /**
   * Of the keepsakes `owner`'s frames name (plan 47, A5), those a wallet linked to the home holds, by token id, with
   * each one's day, read from X Layer. Nothing on the owner's word: no linked wallet, no keepsakes contract, a keepsake
   * that does not exist or is held by another wallet, or a chain that cannot be read (with nothing read before) each
   * leave it out. A keepsake never moves and its page never changes, so what the chain said of one is kept; that it
   * does not exist is kept only briefly.
   */
  keepsakesVouched: (owner: string, ids: readonly string[]) => Promise<Map<string, number>>;
  /** the owner of `owner`'s home is here now (in a room): its links are the last to go when the store is full (A74) */
  seen: (owner: string) => void;
  /** the colour a pet's name shows with in this player's company: 0 unless a linked wallet owns the pet. `fresh`
   * looks at the chain again (after the player changed it), at most once every few seconds per pet. */
  colourOf: (owner: string, petId: unknown, fresh?: boolean) => Promise<number>;
  /** the founder number a pet shows with in this player's company (plan 47, A3): 0 unless a linked wallet owns the
   * pet, by the same rule, cache and limits as its name colour (both are read together). `fresh` looks again, after
   * the player crowned it, at most once every few seconds per pet. */
  founderOf: (owner: string, petId: unknown, fresh?: boolean) => Promise<number>;
}

/** What a pet shows with in its player's company, read together from the chain: name colour and founder number. */
interface Marks {
  colour: number;
  founder: number;
}
const PLAIN: Marks = { colour: 0, founder: 0 };

export function createHomes(
  opts: {
    chain?: HomeChain;
    file?: string;
    now?: () => number;
    freshMs?: number;
    maxHomes?: number;
    cacheEntries?: number;
  } = {},
): Homes {
  const cacheEntries = opts.cacheEntries ?? CACHE_ENTRIES;
  const now = opts.now ?? Date.now;
  const freshMs = opts.freshMs ?? FRESH_MS;
  const maxHomes = opts.maxHomes ?? MAX_LINKED_HOMES;
  const links = new Map<string, Address[]>();
  /** when each linked home was last seen, in ms; a home read from the older file shape counts as seen longest ago */
  const lastSeen = new Map<string, number>();
  if (opts.file && hasStore(opts.file)) {
    try {
      const raw = readStore(opts.file) as Record<string, unknown>;
      for (const [owner, entry] of Object.entries(raw)) {
        // the shape since A74: { w: wallets, seen: ms }; before it: wallets alone
        const list = Array.isArray(entry)
          ? entry
          : entry && typeof entry === "object"
            ? (entry as { w?: unknown }).w
            : null;
        const seenAt =
          !Array.isArray(entry) && entry && typeof entry === "object" ? Number((entry as { seen?: unknown }).seen) : 0;
        if (!OWNER_ID.test(owner) || !Array.isArray(list)) continue;
        const ok = list
          .filter((w): w is string => typeof w === "string" && isAddress(w))
          .map((w) => getAddress(w))
          .slice(0, MAX_LINKED);
        if (ok.length) {
          links.set(owner, ok);
          lastSeen.set(owner, Number.isFinite(seenAt) ? seenAt : 0);
        }
      }
    } catch {
      // a damaged file starts with no links rather than stopping the server
    }
  }
  let timer: NodeJS.Timeout | null = null;
  const save = () => {
    if (!opts.file || timer) return;
    timer = setTimeout(() => {
      timer = null;
      try {
        saveJson(
          opts.file!,
          Object.fromEntries([...links].map(([owner, w]) => [owner, { w, seen: lastSeen.get(owner) ?? 0 }])),
        );
      } catch (e) {
        process.stderr.write(`home links not saved: ${(e as Error).message}\n`);
      }
    }, SAVE_DELAY_MS);
    timer.unref?.();
  };

  const views = new Map<string, { at: number; view: HomeView }>();
  /** what the chain said of each keepsake, by token id; `fact` null: it did not exist when read at `at` */
  const keepsakeFacts = new Map<string, { at: number; fact: KeepsakeFact | null }>();
  /** uncached home views each visitor may cause a minute (A81) */
  const viewers = new RateLimiter(VIEWS_PER_MINUTE, 60_000);
  /** name colours and founder numbers read, by `owner:petId` */
  const colours = new Map<string, { at: number; marks: Marks }>();
  /** colour reads under way, and the pets each player has had read this hour (A52) */
  const reading = new Map<string, Promise<Marks>>();
  const askedBy = new Map<string, { since: number; pets: Set<string> }>();
  const forget = (owner: string) => {
    views.delete(owner);
    for (const k of colours.keys()) if (k.startsWith(`${owner}:`)) colours.delete(k);
  };

  const wallets = (owner: string) => links.get(owner) ?? [];

  /**
   * A pet's name colour and founder number in `owner`'s company, both 0 unless a wallet linked to the home owns the pet
   * (one ownerOf read vouches for both). Cached a minute, or `freshMs` when asked fresh; at most COLOUR_PETS_PER_HOUR
   * distinct pets read per player an hour (A52), the rest answered from what is known.
   */
  const marksOf = async (owner: string, petId: unknown, fresh: boolean): Promise<Marks> => {
    if (typeof petId !== "string" || !/^\d{1,20}$/.test(petId) || petId === "0") return PLAIN;
    const ws = wallets(owner);
    if (!ws.length || !opts.chain) return PLAIN;
    const key = `${owner}:${petId}`;
    const cached = colours.get(key);
    if (cached && now() - cached.at < (fresh ? freshMs : CACHE_MS)) return cached.marks;
    // the same pet asked again while it is being read waits for that read (A52)
    const flying = reading.get(key);
    if (flying) return flying;
    const t = now();
    const asked = askedBy.get(owner);
    const window = asked && t - asked.since < 3_600_000 ? asked : { since: t, pets: new Set<string>() };
    if (!window.pets.has(petId) && window.pets.size >= COLOUR_PETS_PER_HOUR) return cached?.marks ?? PLAIN;
    window.pets.add(petId);
    remember(askedBy, owner, window, cacheEntries);
    const read = (async (): Promise<Marks> => {
      try {
        const id = BigInt(petId);
        const holder = getAddress(await opts.chain!.ownerOf(id));
        if (!ws.includes(holder)) {
          remember(colours, key, { at: now(), marks: PLAIN }, cacheEntries);
          return PLAIN;
        }
        const [colour, founder] = await Promise.all([
          opts.chain!.nameColour(id),
          opts.chain!.founderNumber ? opts.chain!.founderNumber(id) : Promise.resolve(0),
        ]);
        const marks = {
          colour: Number.isInteger(colour) && colour > 0 && colour <= 32 ? colour : 0,
          founder: Number.isSafeInteger(founder) && founder > 0 ? founder : 0,
        };
        remember(colours, key, { at: now(), marks }, cacheEntries);
        return marks;
      } catch {
        return cached?.marks ?? PLAIN;
      } finally {
        reading.delete(key);
      }
    })();
    reading.set(key, read);
    return read;
  };

  return {
    wallets,
    seen: (owner) => {
      if (!links.has(owner)) return;
      lastSeen.set(owner, now());
      save();
    },
    link: async (owner, wallet, signature) => {
      if (
        !OWNER_ID.test(owner) ||
        typeof wallet !== "string" ||
        !isAddress(wallet) ||
        typeof signature !== "string" ||
        !/^0x[0-9a-fA-F]{130}$/.test(signature)
      )
        return { ok: false, reason: "invalid" };
      let signer: Address;
      try {
        signer = await recoverMessageAddress({ message: homeLinkMessage(owner), signature: signature as Hex });
      } catch {
        return { ok: false, reason: "signature" };
      }
      const w = getAddress(wallet);
      if (signer !== w) return { ok: false, reason: "signature" };
      const cur = wallets(owner);
      if (cur.includes(w)) return { ok: true, wallets: cur };
      if (cur.length >= MAX_LINKED) return { ok: false, reason: "full" };
      // full: the home seen longest ago is let go, so the store never closes to new players (A74)
      if (!cur.length && links.size >= maxHomes) {
        let oldest: string | null = null;
        for (const [o, t] of lastSeen) if (oldest === null || t < lastSeen.get(oldest)!) oldest = o;
        if (oldest === null) return { ok: false, reason: "serverFull" };
        links.delete(oldest);
        lastSeen.delete(oldest);
        forget(oldest);
      }
      const next = [...cur, w];
      links.set(owner, next);
      lastSeen.set(owner, now());
      forget(owner);
      save();
      return { ok: true, wallets: next };
    },
    unlink: (owner, wallet) => {
      if (!OWNER_ID.test(owner) || typeof wallet !== "string" || !isAddress(wallet))
        return { ok: false, reason: "invalid" };
      const w = getAddress(wallet);
      const next = wallets(owner).filter((x) => x !== w);
      if (next.length) links.set(owner, next);
      else {
        links.delete(owner);
        lastSeen.delete(owner);
      }
      forget(owner);
      save();
      return { ok: true, wallets: next };
    },
    view: async (owner, who) => {
      const ws = wallets(owner);
      if (!ws.length || !opts.chain) return BARE;
      const cached = views.get(owner);
      if (cached && now() - cached.at < CACHE_MS) return cached.view;
      // a visitor past their reads this minute sees what is known of the home, or its game pieces (A81)
      if (who !== undefined && !viewers.take(who, now())) return cached?.view ?? BARE;
      try {
        const [packs, held, passes] = await Promise.all([
          opts.chain.roomPacks(ws),
          opts.chain.piecesHeld(ws),
          opts.chain.passesHeld ? opts.chain.passesHeld(ws) : Promise.resolve([]),
        ]);
        const p = Number.isInteger(packs) && packs > 0 ? Math.min(MAX_PACKS, packs) : 0;
        const view: HomeView = {
          capacity: MAX_PLACED + ROOM_PER_PACK * p,
          held: held.filter(isChainPiece),
          passes: [...new Set(passes)],
        };
        remember(views, owner, { at: now(), view }, cacheEntries);
        return view;
      } catch {
        return cached?.view ?? BARE;
      }
    },
    keepsakesVouched: async (owner, ids) => {
      const out = new Map<string, number>();
      const ws = wallets(owner);
      const chain = opts.chain;
      if (!ws.length || !chain?.keepsakes) return out;
      const asked = [...new Set(ids.filter((id) => KEEPSAKE_ID.test(id)))].slice(0, MOST_FRAMES);
      const known = (id: string) => {
        const c = keepsakeFacts.get(id);
        return c && (c.fact || now() - c.at < CACHE_MS) ? c : undefined;
      };
      const unread = asked.filter((id) => !known(id));
      if (unread.length) {
        try {
          const facts = await chain.keepsakes(unread.map((id) => BigInt(id)));
          unread.forEach((id, i) => {
            const f = facts[i];
            const fact =
              f && isAddress(f.owner) && Number.isInteger(f.day) ? { owner: getAddress(f.owner), day: f.day } : null;
            remember(keepsakeFacts, id, { at: now(), fact }, cacheEntries);
          });
        } catch {
          // X Layer cannot be read: only what was read before is vouched for
        }
      }
      for (const id of asked) {
        const fact = keepsakeFacts.get(id)?.fact;
        if (fact && ws.includes(fact.owner)) out.set(id, fact.day);
      }
      return out;
    },
    colourOf: async (owner, petId, fresh = false) => (await marksOf(owner, petId, fresh)).colour,
    founderOf: async (owner, petId, fresh = false) => (await marksOf(owner, petId, fresh)).founder,
  };
}
