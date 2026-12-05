/**
 * Shared home decorations: what each player has placed at home, kept on the
 * server so friends who visit see the room as its owner left it, even while the
 * owner is away. A home belongs to the secret key its owner's device holds: a
 * player id is derived from that key (@lingxi/chain player.ts), so only the key
 * behind an id can claim it, and seeing someone's id or home link gives no way
 * to take their home, even before they first use it. A keyed id is checked from
 * its key alone, so nothing is stored for a player until their home holds
 * something, and a full store never keeps a new player out of the rooms. Homes
 * bound before ids came from keys keep the key they were bound to. Only the key's
 * hash is stored.
 *
 * What a keyed home holds is a copy of what its owner's own game holds, sent again
 * on every connection; so when the store is full, the keyed home active least
 * recently makes room, and its owner's next visit puts it back. A home from before
 * keyed ids is never dropped, since its key binding exists only here.
 */

import { createHash } from "node:crypto";
import { PLAYER_SECRET, playerIdFor } from "@lingxi/chain";
import { DECOR_BY_ID, PLACE_AREA, ROOM_MAX } from "@lingxi/world";
import type { PassSeason } from "@lingxi/chain";
import { hasStore, readStore, saveJson } from "./durable";
import { KEEPSAKE_FRAME_PIECES, KEEPSAKE_ID, SEASON_HOME_PIECES, frameDay, passSeason } from "./passes";

/**
 * A home's pieces. A keepsake's frame (plan 47, A5) may carry the keepsake it shows, by token id: visitors are shown
 * the frame only while the chain vouches that a linked wallet holds that keepsake and that it is of the frame's day
 * (homes.ts, live.ts).
 */
export type Placed = Array<{ id: string; x: number; y: number; keepsake?: string }>;

const MAX_HOMES = 50_000;
const SAVE_DELAY_MS = 2_000;
const OWNER_ID = /^[a-z0-9]{6,32}$/;
/** A keyed player id (@lingxi/chain playerIdFor): its home can be dropped and restored by its owner. */
const KEYED_ID = /^[0-9a-f]{24}$/;

const hash = (secret: string): string => createHash("sha256").update(`lingxi-decor:${secret}`).digest("hex");

/**
 * Every piece a home may hold, and its place in the packed form below: the game's pieces (the free ones and those on X
 * Layer, DECOR_BY_ID), then the season passes' home pieces (plan 47, A4), then the keepsakes' frames (A5). New pieces
 * only ever go at the end, so a home packed before keeps its pieces.
 */
const PIECES = [
  ...Object.keys(DECOR_BY_ID),
  ...[...SEASON_HOME_PIECES, ...KEEPSAKE_FRAME_PIECES].filter((id) => !(id in DECOR_BY_ID)),
];
const PIECE = new Map(PIECES.map((id, i) => [id, i]));

/**
 * The courtyard's own decoration spaces (plan 47, A4): eight, apart from the home's 12 to 24, never raised by room
 * packs. Its pieces follow the home's rules: known pieces, each once, inside the same room bounds.
 */
export const COURTYARD_SPACES = 8;

/**
 * Known pieces only, each once, inside the room, at most `most` (a full room, ROOM_MAX); null when the shape is wrong.
 * What visitors see is cut down further to what the home's linked wallets allow (see homes.ts).
 */
export function cleanPlaced(v: unknown, most: number = ROOM_MAX): Placed | null {
  if (!Array.isArray(v) || v.length > most) return null;
  const out: Placed = [];
  for (const p of v) {
    if (!p || typeof p !== "object") return null;
    const { id, x, y, keepsake } = p as Record<string, unknown>;
    if (typeof id !== "string" || !PIECE.has(id) || out.some((o) => o.id === id)) return null;
    if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    // only a frame names a keepsake, and only by a token id's shape; anything else is left off, never guessed
    const shows = frameDay(id) !== null && typeof keepsake === "string" && KEEPSAKE_ID.test(keepsake);
    out.push({
      id,
      x: Math.max(PLACE_AREA.x0, Math.min(PLACE_AREA.x1, Math.round(x))),
      y: Math.max(PLACE_AREA.y0, Math.min(PLACE_AREA.y1, Math.round(y))),
      ...(shows ? { keepsake } : {}),
    });
  }
  return out;
}

/**
 * A home's pieces as one string, in memory (P10): three character codes a piece, its place among the pieces (PIECES)
 * and its x and y. An array of objects took 1,863 bytes for a full room, 93 MB at the cap of 50,000 homes; the string
 * takes 72 characters. The file keeps each home's pieces as the array it always was.
 */
/** a piece the game does not have cannot be packed, and cleanPlaced lets none through: it is left out, never guessed */
const packPieces = (placed: Placed): string =>
  placed
    .flatMap((p) => {
      const i = PIECE.get(p.id);
      return i === undefined ? [] : [String.fromCharCode(i, p.x, p.y)];
    })
    .join("");
/**
 * The pieces packed, then, for frames that name a keepsake, KEEPS and each as `frame=id`, joined by `,`: a token id
 * never fits in a character code, and only a home with frames pays for the few characters it takes. KEEPS is above
 * every code a piece packs to (a piece's place among far fewer pieces, and x and y inside the room).
 */
const KEEPS = String.fromCharCode(0xffff);
const pack = (placed: Placed): string => {
  const keeps = placed.flatMap((p) => (p.keepsake ? [`${p.id}=${p.keepsake}`] : []));
  return keeps.length ? `${packPieces(placed)}${KEEPS}${keeps.join(",")}` : packPieces(placed);
};
function unpack(stored: string): Placed {
  const bar = stored.indexOf(KEEPS);
  const packed = bar < 0 ? stored : stored.slice(0, bar);
  const keeps = new Map(
    (bar < 0 ? "" : stored.slice(bar + 1))
      .split(",")
      .filter(Boolean)
      .map((kv) => kv.split("=") as [string, string]),
  );
  const out: Placed = [];
  for (let i = 0; i + 2 < packed.length; i += 3) {
    const id = PIECES[packed.charCodeAt(i)];
    const keepsake = id ? keeps.get(id) : undefined;
    if (id)
      out.push({ id, x: packed.charCodeAt(i + 1), y: packed.charCodeAt(i + 2), ...(keepsake ? { keepsake } : {}) });
  }
  return out;
}

export interface DecorStore {
  get: (owner: string) => Placed | null;
  /**
   * Saves an owner's decorations, and with `courtyard` the season the home's courtyard is dressed in (plan 47, A4; null
   * takes the choice away, absent keeps it), and with `courtyardPlaced` the courtyard's own pieces (at most
   * COURTYARD_SPACES; absent keeps the layout before); false when the key does not match or the input is bad. Whether
   * visitors see the courtyard is for the chain to say (homes.ts, live.ts).
   */
  set: (
    owner: string,
    secret: unknown,
    placed: unknown,
    courtyard?: unknown,
    courtyardPlaced?: unknown,
  ) => Placed | false;
  /** The season the owner dressed the courtyard in, or null. */
  courtyard: (owner: string) => PassSeason | null;
  /** The pieces the owner placed in the courtyard. */
  courtyardPlaced: (owner: string) => Placed;
  /** Whether this key is the home's: the key a home was bound to, or for a new home the key its id comes from. Stores nothing. */
  authorise: (owner: string, secret: unknown) => boolean;
  /** Whether a home is kept for this owner. */
  holds: (owner: string) => boolean;
  /** How many homes are kept. */
  size: () => number;
}

export function createDecorStore(file?: string, maxHomes = MAX_HOMES, now: () => number = Date.now): DecorStore {
  /** owner → home, ordered from the home active least recently to the one active most recently; its pieces packed */
  const homes = new Map<string, { key: string; packed: string; at: number; yard?: PassSeason; yardPacked?: string }>();
  if (file && hasStore(file)) {
    try {
      const raw = readStore(file) as Record<
        string,
        { key: string; placed: unknown; at?: number; yard?: unknown; yardPlaced?: unknown }
      >;
      const loaded = Object.entries(raw).sort(([, a], [, b]) => (a.at ?? 0) - (b.at ?? 0));
      for (const [owner, h] of loaded) {
        const placed = cleanPlaced(h.placed);
        const yard = passSeason(h.yard);
        const yardPlaced = h.yardPlaced === undefined ? [] : cleanPlaced(h.yardPlaced, COURTYARD_SPACES);
        if (OWNER_ID.test(owner) && typeof h.key === "string" && placed)
          homes.set(owner, {
            key: h.key,
            packed: pack(placed),
            at: typeof h.at === "number" ? h.at : 0,
            ...(yard ? { yard } : {}),
            ...(yardPlaced?.length ? { yardPacked: pack(yardPlaced) } : {}),
          });
      }
    } catch {
      // a damaged file starts an empty store rather than stopping the server
    }
  }
  let timer: NodeJS.Timeout | null = null;
  const save = () => {
    if (!file || timer) return;
    timer = setTimeout(() => {
      timer = null;
      try {
        const kept = [...homes].map(([o, h]) => [
          o,
          {
            key: h.key,
            placed: unpack(h.packed),
            at: h.at,
            ...(h.yard ? { yard: h.yard } : {}),
            ...(h.yardPacked ? { yardPlaced: unpack(h.yardPacked) } : {}),
          },
        ]);
        saveJson(file, undefined, JSON.stringify(Object.fromEntries(kept)));
      } catch (e) {
        process.stderr.write(`decor store not saved: ${(e as Error).message}\n`);
      }
    }, SAVE_DELAY_MS);
    timer.unref?.();
  };
  return {
    get: (owner) => {
      const held = homes.get(owner);
      return held ? unpack(held.packed) : null;
    },
    authorise: (owner, secret) => {
      if (!OWNER_ID.test(owner) || typeof secret !== "string" || !PLAYER_SECRET.test(secret)) return false;
      const key = hash(secret);
      const held = homes.get(owner);
      if (!held) return owner === playerIdFor(secret);
      if (held.key !== key) return false;
      // the owner arrived: their home is the most recently active
      homes.delete(owner);
      homes.set(owner, { ...held, at: now() });
      return true;
    },
    holds: (owner) => homes.has(owner),
    courtyard: (owner) => homes.get(owner)?.yard ?? null,
    courtyardPlaced: (owner) => unpack(homes.get(owner)?.yardPacked ?? ""),
    size: () => homes.size,
    set: (owner, secret, raw, courtyard, courtyardRaw) => {
      if (!OWNER_ID.test(owner) || typeof secret !== "string" || !PLAYER_SECRET.test(secret)) return false;
      const placed = cleanPlaced(raw);
      if (!placed) return false;
      // a dress named must be a season's; absent keeps the one chosen before
      const chosen = passSeason(courtyard);
      if (courtyard !== undefined && courtyard !== null && !chosen) return false;
      // the courtyard's pieces: as the home's, at most its eight spaces; absent keeps the layout before
      const yardPlaced = courtyardRaw === undefined ? undefined : cleanPlaced(courtyardRaw, COURTYARD_SPACES);
      if (yardPlaced === null) return false;
      const key = hash(secret);
      const held = homes.get(owner);
      if (held && held.key !== key) return false;
      if (!held && owner !== playerIdFor(secret)) return false;
      const yard = courtyard === undefined ? held?.yard : (chosen ?? undefined);
      const yardPacked = yardPlaced === undefined ? held?.yardPacked : pack(yardPlaced);
      // a new home is kept only once it holds something (pieces, a courtyard's dress or its pieces), and only while
      // there is room
      if (!held && placed.length === 0 && !yard && !yardPacked) return placed;
      if (!held && homes.size >= maxHomes) {
        // the keyed home active least recently makes room; its owner's game sends it again on their next visit
        let idle: string | null = null;
        for (const o of homes.keys())
          if (KEYED_ID.test(o)) {
            idle = o;
            break;
          }
        if (!idle) return false;
        homes.delete(idle);
      }
      homes.delete(owner);
      homes.set(owner, {
        key,
        packed: pack(placed),
        at: now(),
        ...(yard ? { yard } : {}),
        ...(yardPacked ? { yardPacked } : {}),
      });
      save();
      return placed;
    },
  };
}
