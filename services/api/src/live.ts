/**
 * Live rooms: other players' pets in the same place, in real time.
 *
 * Every world room is a shared space; each player's home is its own space that
 * friends can visit by link ("home:<owner>"). A space holds at most CAPACITY
 * pets; beyond that, players are spread over parallel copies so rooms never
 * feel crowded. Messages are small JSON frames; everything a client sends is
 * checked, trimmed and rate limited before anyone else sees it.
 *
 * A player is in a room only as itself: its hello carries the secret key its id
 * comes from (see decor.ts), so an id seen in a room cannot be used by anyone
 * else. One address holds at most MAX_PER_ADDRESS connections, and one IPv6 /48 at most PREFIX_SHARE times that.
 */

import type { IncomingMessage } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { COURTYARD_SPACES, type DecorStore, type Placed, createDecorStore } from "./decor";
import { type Homes, visible } from "./homes";
import { courtyardShown } from "./passes";
import type { PassSeason } from "@lingxi/chain";
import { CARD_MAX, canonicalCard, isRelayAddress, shownName } from "@lingxi/game";
import { MAX_PLACED } from "@lingxi/world";
import { FREE_SHARE, PREFIX_SHARE, RateLimiter, prefixOf, shareOf } from "./limit";
import { callerFrom } from "./clientIp";
import { BLOCKED_WORDS as BLOCKED } from "./words";

export const CAPACITY = 24;
/** Connections one address may hold: enough for a family's or a classroom's devices behind one router, not a flood. */
export const MAX_PER_ADDRESS = 12;
/**
 * Connections the server holds in all (P10): each costs about 22 KB of the server's memory before its card, and 4,000
 * with their cards could take 136 MB.
 */
export const MAX_CONNECTIONS = 1_500;
/**
 * All the pets' cards the rooms hold together (P10), each network its share of what is free, as the other shelves share
 * theirs: past it a card is not kept, and whoever asks for it is told it is unavailable.
 */
export const CARD_BUDGET = 24 * 1024 * 1024;
/** New homes (the first decorations or the first wallet for an id) one address may make in a day. */
export const MAX_NEW_HOMES_PER_DAY = 5;
const MAX_FRAME = 12_288;
/**
 * What may wait in the server for one socket (A143): a socket that stops reading is closed past this, rather than
 * hold everything sent to it until its pong is missed. Ten of the largest cards; a reading socket never gets near it.
 */
export const MAX_BUFFERED = 256 * 1024;
/** A pet's card is the one message allowed to be longer: the game's whole card budget, with room for its envelope (A26). */
const MAX_CARD_FRAME = 2 * CARD_MAX + 1_024;
/** A card may hold as many lessons as a pet can learn (it was 8, which dropped a well-taught pet's card, A26). */
const PROPOSAL_MS = 120_000;
/** What the room keeps of a card that does not read as a pet card: the game reads it as damaged (A77). */
export const DAMAGED_CARD = '{"damaged":true}';
/** The most proposals one pet holds waiting for an answer (A64). */
const MAX_PROPOSALS = 16;
/**
 * The pets one connection remembers being sent the card of (P10): past it, the one sent longest ago is let go, and asked
 * about again it is sent its card whole, as to a connection that never asked. Two full rooms' worth: a player in one
 * room, or moving between two, is never sent a card twice.
 */
export const CARDS_KEPT = 2 * CAPACITY + 16;
const SAY_MAX = 60;
const NAME_MAX = 12;
const LINES = new Set(["gentle", "bold", "curious"]);
const STAGES = new Set(["baby", "child", "teen", "adult", "elder"]);
const EMOTES = new Set(["wave", "heart", "laugh", "sleepy", "dance", "gift"]);

export interface Member {
  id: string;
  name: string;
  line: string;
  stage: string;
  mood: number;
  x: number;
  /** the pet's name colour (plan 4.9), present only when a wallet linked to this player's home owns the pet */
  colour?: number;
  /** the pet's founder number (plan 47, A3), present only when a wallet linked to this player's home owns the pet */
  founder?: number;
  /** the owner's TapeRelay address for pet letters (H13), passed on only in its exact form */
  relay?: string;
}

interface Client {
  ws: WebSocket;
  member: Member;
  /** the pet's taught lessons as JSON, shared so friends can spar against its real brain */
  card: string | null;
  /** who has asked this client's owner to raise a little one together, and when */
  proposals: Map<string, number>;
  space: string | null;
  /** the pet's id on X Layer, as the client said in its hello; its name colour is read from it */
  petId: string | null;
  /** the visitor's address, for the limits kept per address */
  address: string;
  tokens: number;
  last: number;
  /** bumped each time the card changes: an asker is sent a card once per change (A61) */
  cardVersion: number;
  /** the card version of each pet this client has been sent, the most recent `cardsKept` (P10) */
  seen: Map<string, number>;
  /** when this client last asked for cards, for the per-connection limit */
  asks: number[];
  /** answered the last ping; when it last sent anything */
  alive: boolean;
  heard: number;
  /** a full card is still going out to this socket: no second one is queued behind it (A143) */
  cardWaiting?: boolean;
  /** its pet's card was sent and could not be kept, the budget or its network's share being spent (P10) */
  cardUnkept?: boolean;
}

/** How a room watches its connections and limits asks (A61). */
export interface RoomLimits {
  /** a connection that sends nothing for this long is closed with 4001 ("idle") */
  idleMs: number;
  /** every connection is pinged this often, and dropped if it has not answered the last ping */
  pingMs: number;
  /** asks for a card one connection may make in a minute, and one address */
  asksPerConnection: number;
  asksPerAddress: number;
  /** the pets one connection remembers being sent the card of (P10) */
  cardsKept: number;
  /** the characters of cards all the rooms keep together (P10) */
  cardBudget: number;
  /** a network may hold at most this part of what is free of the budget (P10, A141) */
  cardShare: number;
}
const ROOM_LIMITS: RoomLimits = {
  idleMs: 15 * 60_000,
  pingMs: 30_000,
  asksPerConnection: 6,
  asksPerAddress: 30,
  cardsKept: CARDS_KEPT,
  cardBudget: CARD_BUDGET,
  cardShare: FREE_SHARE,
};
/** The close code for a connection let go for being idle: the game reconnects on the player's next action. */
export const IDLE_CLOSE = 4001;

const clean = (s: unknown, max: number): string =>
  typeof s === "string"
    ? s
        .replace(/[\u0000-\u001f\u007f<>]/g, "")
        .trim()
        .slice(0, max)
    : "";

/** A pet's on-chain identity, passed along so a family can be made on chain; checked for shape only. */
function chainInfo(v: unknown): { petId: string; owner: string; brain: string } | undefined {
  if (!v || typeof v !== "object") return undefined;
  const c = v as Record<string, unknown>;
  if (typeof c.petId !== "string" || !/^\d{1,20}$/.test(c.petId)) return undefined;
  if (typeof c.owner !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(c.owner)) return undefined;
  if (typeof c.brain !== "string" || !/^\d{1,20}$/.test(c.brain)) return undefined;
  return { petId: c.petId, owner: c.owner, brain: c.brain };
}

/** A world room ("room:65") or a home ("home:<owner id>"); anything else is refused. */
export function validSpace(s: unknown): string | null {
  if (typeof s !== "string") return null;
  if (/^room:\d{1,4}$/.test(s)) return s;
  if (/^home:[a-z0-9]{6,32}$/.test(s)) return s;
  return null;
}

export class LiveRooms {
  private readonly clients = new Set<Client>();
  private readonly spaces = new Map<string, Set<Client>>();

  private readonly limits: RoomLimits;
  private readonly askers: RateLimiter;
  private watching: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly decor: DecorStore = createDecorStore(),
    private readonly homes?: Homes,
    limits: Partial<RoomLimits> = {},
  ) {
    this.limits = { ...ROOM_LIMITS, ...limits };
    this.askers = new RateLimiter(this.limits.asksPerAddress, 60_000);
  }

  /** Pings every connection, drops one that did not answer the last ping, and closes one silent past the idle time. */
  private watch(): void {
    if (this.watching) return;
    this.watching = setInterval(() => {
      const now = Date.now();
      for (const c of this.clients) {
        if (!c.alive) {
          c.ws.terminate();
          continue;
        }
        if (now - c.heard > this.limits.idleMs) {
          c.ws.close(IDLE_CLOSE, "idle");
          continue;
        }
        c.alive = false;
        try {
          c.ws.ping();
        } catch {
          c.ws.terminate();
        }
      }
    }, this.limits.pingMs);
    this.watching.unref?.();
  }

  /**
   * A home as a visitor sees it: what the owner placed, cut to what its linked wallets allow on X Layer, and the
   * courtyard's dress (plan 47, A4): the season the owner chose while a linked wallet holds its pass, else the first
   * pass held, else null (no courtyard).
   */
  private async shown(
    owner: string,
    who?: string,
  ): Promise<{ placed: Placed; courtyard: PassSeason | null; courtyardPlaced: Placed }> {
    const placed = this.decor.get(owner) ?? [];
    const yardPlaced = this.decor.courtyardPlaced(owner);
    const view = this.homes ? await this.homes.view(owner, who) : { capacity: MAX_PLACED, held: [], passes: [] };
    const courtyard = courtyardShown(this.decor.courtyard(owner), view.passes);
    // a keepsake's frame (plan 47, A5) shows only with a keepsake the chain says a linked wallet holds, of its day
    const named = [...placed, ...(courtyard ? yardPlaced : [])].flatMap((p) => (p.keepsake ? [p.keepsake] : []));
    const frames =
      this.homes && named.length ? await this.homes.keepsakesVouched(owner, named) : new Map<string, number>();
    return {
      placed: visible(placed, view, frames),
      courtyard,
      // the courtyard's own pieces, only while a linked wallet holds a pass, by the same on-chain rule, in its 8 spaces
      courtyardPlaced: courtyard ? visible(yardPlaced, { capacity: COURTYARD_SPACES, held: view.held }, frames) : [],
    };
  }

  /** Sends a home's pieces and its courtyard to everyone in it (every copy of the space). */
  private async showHome(owner: string): Promise<void> {
    const home = await this.shown(owner);
    const space = `home:${owner}`;
    for (const key of this.spaces.keys())
      if (key === space || key.startsWith(`${space}#`)) this.broadcast(key, { t: "decor", owner, ...home });
  }

  /**
   * Reads a member's name colour and tells everyone in its space when it changed (colour 0 is plain). A colour is
   * only ever given while a wallet linked to the player's home owns the pet; see Homes.colourOf.
   */
  private async recolour(c: Client, fresh: boolean): Promise<void> {
    if (!this.homes) return;
    const id = c.member.id;
    const petId = c.petId;
    const colour = petId ? await this.homes.colourOf(id, petId, fresh) : 0;
    // the client may have said hello as another pet in the meantime; then that hello's reading counts
    if (c.member.id !== id || c.petId !== petId || (c.member.colour ?? 0) === colour) return;
    const next: Member = { ...c.member };
    if (colour) next.colour = colour;
    else delete next.colour;
    c.member = next;
    if (c.space) this.broadcast(c.space, { t: "colour", id, colour });
  }

  /**
   * Reads a member's founder number and tells everyone in its space when it changed (0 is none): {t:"founder", id,
   * founder}, as the name colour's message carries `colour`. As with the name colour, a number is only ever given while
   * a wallet linked to the player's home owns the pet, read from FounderEggs; see Homes.founderOf.
   */
  private async refound(c: Client, fresh: boolean): Promise<void> {
    if (!this.homes) return;
    const id = c.member.id;
    const petId = c.petId;
    const number = petId ? await this.homes.founderOf(id, petId, fresh) : 0;
    // the client may have said hello as another pet in the meantime; then that hello's reading counts
    if (c.member.id !== id || c.petId !== petId || (c.member.founder ?? 0) === number) return;
    const next: Member = { ...c.member };
    if (number) next.founder = number;
    else delete next.founder;
    c.member = next;
    if (c.space) this.broadcast(c.space, { t: "founder", id, founder: number });
  }

  stats(): { online: number; spaces: number } {
    return { online: [...this.clients].filter((c) => c.space).length, spaces: this.spaces.size };
  }

  /** Picks the first copy of a space with room to spare. */
  private placeIn(space: string): string {
    for (let i = 0; ; i++) {
      const key = i === 0 ? space : `${space}#${i}`;
      const set = this.spaces.get(key);
      if (!set || set.size < CAPACITY) return key;
    }
  }

  private send(c: Client, msg: unknown, sent?: () => void): void {
    if (c.ws.readyState !== c.ws.OPEN) return;
    // a socket that stops reading is closed rather than kept filling the server's memory (A143)
    if (c.ws.bufferedAmount > MAX_BUFFERED) {
      c.ws.terminate();
      return;
    }
    c.ws.send(JSON.stringify(msg), sent ? () => sent() : undefined);
  }

  private broadcast(space: string, msg: unknown, except?: Client): void {
    for (const c of this.spaces.get(space) ?? []) if (c !== except) this.send(c, msg);
  }

  private leave(c: Client): void {
    if (!c.space) return;
    const set = this.spaces.get(c.space);
    set?.delete(c);
    this.broadcast(c.space, { t: "left", id: c.member.id });
    if (set && set.size === 0) this.spaces.delete(c.space);
    c.space = null;
  }

  private join(c: Client, space: string): void {
    this.leave(c);
    const key = this.placeIn(space);
    let set = this.spaces.get(key);
    if (!set) {
      set = new Set();
      this.spaces.set(key, set);
    }
    set.add(c);
    c.space = key;
    this.send(c, { t: "room", space: key, members: [...set].filter((o) => o !== c).map((o) => o.member) });
    this.broadcast(key, { t: "joined", member: c.member }, c);
    // a home shows its owner's decorations to everyone who comes in, as its linked wallets allow
    if (space.startsWith("home:")) {
      const owner = space.slice(5);
      // the visitor's own views of homes are limited (A81)
      void this.shown(owner, c.address).then((home) => {
        if (c.space?.startsWith(space)) this.send(c, { t: "decor", owner, ...home });
      });
    }
  }

  /** Token bucket: 8 messages, refilled at 2 per second. */
  private allow(c: Client): boolean {
    const now = Date.now();
    c.tokens = Math.min(8, c.tokens + ((now - c.last) / 1000) * 2);
    c.last = now;
    if (c.tokens < 1) return false;
    c.tokens -= 1;
    return true;
  }

  /** `c` was sent `id`'s card at `version`: remembered as the most recent, the oldest let go past the bound (P10). */
  private sentCard(c: Client, id: string, version: number): void {
    c.seen.delete(id);
    c.seen.set(id, version);
    for (const oldest of c.seen.keys()) {
      if (c.seen.size <= this.limits.cardsKept) break;
      c.seen.delete(oldest);
    }
  }

  /** Another client in the same space, by member id. */
  private peer(c: Client, id: unknown): Client | null {
    if (!c.space || !c.member.id || typeof id !== "string") return null;
    return [...(this.spaces.get(c.space) ?? [])].find((o) => o.member.id === id && o !== c) ?? null;
  }

  /** the characters of cards kept, in all and by network (P10) */
  private cardChars = 0;
  private readonly netCards = new Map<string, number>();

  /** a connection's network: its IPv6 /48, else its address */
  private networkOf(c: Client): string {
    return prefixOf(c.address) ?? c.address;
  }

  private countCard(c: Client, by: number): void {
    if (!by) return;
    const net = this.networkOf(c);
    const n = (this.netCards.get(net) ?? 0) + by;
    if (n > 0) this.netCards.set(net, n);
    else this.netCards.delete(net);
    this.cardChars += by;
  }

  /**
   * Keeps `card` as `c`'s pet's card when it fits: within the budget, and within its network's share of what is free (a
   * sixteenth of it, at most twelve connections' full cards, an IPv6 /48 four addresses' worth). One that does not fit
   * is not kept, and whoever asks for it is told it is unavailable; the game sends it again every beat, so it is kept
   * once there is room (P10).
   */
  private keepCard(c: Client, card: string): void {
    const had = c.card?.length ?? 0;
    const theirs = (this.netCards.get(this.networkOf(c)) ?? 0) - had;
    const kept = this.cardChars - had;
    const cap = MAX_PER_ADDRESS * CARD_MAX * (prefixOf(c.address) !== null ? PREFIX_SHARE : 1);
    const fits =
      kept + card.length <= this.limits.cardBudget &&
      theirs + card.length <= shareOf(cap, this.limits.cardBudget - kept, theirs, this.limits.cardShare);
    // a card still not kept is no change: those who ask are told so as before
    if (!fits && c.cardUnkept && c.card === null) return;
    this.countCard(c, -had);
    if (fits) {
      c.card = card;
      c.cardUnkept = false;
      this.countCard(c, card.length);
    } else {
      c.card = null;
      c.cardUnkept = true;
    }
    c.cardVersion++;
  }

  /** new homes per address per day: a home kept on the server costs a little of its room, so no one fills it */
  private readonly newHomes = new RateLimiter(MAX_NEW_HOMES_PER_DAY, 86_400_000);

  /** True when this would make a home the server does not keep yet, and the address has used its day's share. */
  private overHomeShare(c: Client): boolean {
    const id = c.member.id;
    const fresh = !this.decor.holds(id) && !(this.homes?.wallets(id).length ?? 0);
    return fresh && !this.newHomes.take(c.address);
  }

  handle(ws: WebSocket, address = "local"): void {
    const c: Client = {
      ws,
      card: null,
      proposals: new Map(),
      member: { id: "", name: "", line: "gentle", stage: "baby", mood: 1, x: 64 },
      space: null,
      petId: null,
      address,
      tokens: 8,
      last: Date.now(),
      cardVersion: 0,
      seen: new Map(),
      asks: [],
      alive: true,
      heard: Date.now(),
    };
    this.clients.add(c);
    this.watch();
    ws.on("pong", () => (c.alive = true));
    ws.on("message", (raw, isBinary) => {
      c.heard = Date.now();
      if (isBinary) return;
      const text = raw.toString();
      if (text.length > MAX_CARD_FRAME || !this.allow(c)) return;
      let m: Record<string, unknown>;
      try {
        m = JSON.parse(text) as Record<string, unknown>;
      } catch {
        return;
      }
      // every message but a card stays small; a card may be as long as the game's card budget (A26)
      if (text.length > MAX_FRAME && m.t !== "card") return;
      this.onMessage(c, m);
    });
    ws.on("close", () => {
      this.leave(c);
      this.clients.delete(c);
      // its card's room goes back to the budget
      this.countCard(c, -(c.card?.length ?? 0));
      c.card = null;
    });
    ws.on("error", () => ws.close());
  }

  private onMessage(c: Client, m: Record<string, unknown>): void {
    switch (m.t) {
      case "hello": {
        const id = clean(m.id, 32).toLowerCase();
        // only the device holding the key behind this id may be it
        if (!/^[a-z0-9]{6,32}$/.test(id) || !this.decor.authorise(id, m.key))
          return this.send(c, { t: "refused", reason: "id" });
        // a hidden character is shown, so no pet in the room can pass for another (A16)
        const name = shownName(m.name, NAME_MAX) || "Pet";
        c.member = {
          id,
          name: BLOCKED.test(name) ? "Pet" : name,
          line: LINES.has(m.line as string) ? (m.line as string) : "gentle",
          stage: STAGES.has(m.stage as string) ? (m.stage as string) : "baby",
          mood: Number.isInteger(m.mood) ? Math.max(0, Math.min(3, m.mood as number)) : 1,
          x: 64,
          // a TapeRelay user identity on an official node, or nothing: never a URL or a host of the sender's choosing
          ...(isRelayAddress(m.relay) ? { relay: m.relay } : {}),
        };
        // the player is here: its home's links are the last to go when the server's store of them is full (A74)
        this.homes?.seen(id);
        const space = validSpace(m.space);
        if (space) this.join(c, space);
        // the pet's name colour, only when a wallet linked to this player's home owns the pet on X Layer
        c.petId = typeof m.petId === "string" && /^\d{1,20}$/.test(m.petId) ? m.petId : null;
        void this.recolour(c, false);
        // and its founder number, by the same rule
        void this.refound(c, false);
        return;
      }
      case "go": {
        const space = validSpace(m.space);
        if (space && c.member.id) this.join(c, space);
        return;
      }
      case "relay": {
        // a relay identity made after this pet came in (H13): set once, in its exact form, and told to the room
        if (!c.member.id || c.member.relay || !isRelayAddress(m.relay)) return;
        c.member = { ...c.member, relay: m.relay };
        if (c.space) this.broadcast(c.space, { t: "relay", id: c.member.id, relay: m.relay }, c);
        return;
      }
      case "pos": {
        if (!c.space || typeof m.x !== "number" || !Number.isFinite(m.x)) return;
        c.member = { ...c.member, x: Math.max(8, Math.min(120, Math.round(m.x))) };
        this.broadcast(c.space, { t: "pos", id: c.member.id, x: c.member.x }, c);
        return;
      }
      case "mood": {
        if (!c.space || !Number.isInteger(m.mood)) return;
        c.member = { ...c.member, mood: Math.max(0, Math.min(3, m.mood as number)) };
        this.broadcast(c.space, { t: "mood", id: c.member.id, mood: c.member.mood }, c);
        return;
      }
      case "emote": {
        if (!c.space || !EMOTES.has(m.kind as string)) return;
        const to = typeof m.to === "string" ? clean(m.to, 32) : undefined;
        this.broadcast(c.space, { t: "emote", id: c.member.id, kind: m.kind, ...(to ? { to } : {}) });
        return;
      }
      case "decor": {
        // only for your own home, and only with the key your device bound it to
        if (!c.member.id) return;
        const something = Array.isArray(m.placed) && m.placed.length > 0;
        if (something && this.overHomeShare(c)) return this.send(c, { t: "decorRefused", reason: "tooMany" });
        // the courtyard's dress travels with the pieces: a season, null to take it away, or absent to keep it
        // and the courtyard's own pieces likewise: a list, or absent to keep them
        const placed = this.decor.set(c.member.id, m.key, m.placed, m.courtyard, m.courtyardPlaced);
        if (!placed) return this.send(c, { t: "decorRefused" });
        void this.showHome(c.member.id);
        return;
      }
      case "link":
      case "unlink": {
        // a wallet joins or leaves this player's home: only with the home's own key, and to join, the wallet's signature
        if (!this.homes || !c.member.id) return;
        const owner = c.member.id;
        if (!this.decor.authorise(owner, m.key)) return this.send(c, { t: "linked", ok: false, reason: "key" });
        if (m.t === "link" && this.overHomeShare(c)) return this.send(c, { t: "linked", ok: false, reason: "tooMany" });
        const done = (r: { ok: true; wallets: string[] } | { ok: false; reason: string }) => {
          this.send(
            c,
            r.ok ? { t: "linked", ok: true, wallets: r.wallets } : { t: "linked", ok: false, reason: r.reason },
          );
          if (!r.ok) return;
          void this.showHome(owner);
          // the player's pets already out in rooms gain or lose their colour with the wallets that vouch for it
          for (const other of this.clients)
            if (other.member.id === owner) {
              void this.recolour(other, false);
              void this.refound(other, false);
            }
        };
        if (m.t === "unlink") done(this.homes.unlink(owner, m.wallet));
        else void this.homes.link(owner, m.wallet, m.signature).then(done);
        return;
      }
      case "recolour": {
        // the player changed the name colour on chain: look again (the homes service limits how often)
        if (c.member.id) void this.recolour(c, true);
        return;
      }
      case "recrown": {
        // the player made the pet a founder on chain: look again (the homes service limits how often)
        if (c.member.id) void this.refound(c, true);
        return;
      }
      case "links": {
        if (!this.homes || !c.member.id || !this.decor.authorise(c.member.id, m.key)) return;
        this.send(c, { t: "linked", ok: true, wallets: this.homes.wallets(c.member.id) });
        return;
      }
      case "card": {
        if (typeof m.lessons !== "string" || m.lessons.length > CARD_MAX) return;
        // a pet card: its lessons, and for a child its family (parents' lessons), kept only in its own shape, so nothing
        // a sender adds travels with it (A77); whoever uses it still validates it in full
        // a card that does not read as one is kept as a short mark the game reads as damaged, so a friend is told the
        // card is damaged, as before, and none of it travels
        const card = canonicalCard(m.lessons) ?? DAMAGED_CARD;
        if (card === c.card) return;
        this.keepCard(c, card);
        return;
      }
      case "propose": {
        const target = this.peer(c, m.to);
        if (!target) return;
        // a target keeps only recent proposals, and at most MAX_PROPOSALS, the oldest dropped (A64)
        const now = Date.now();
        for (const [who, at] of target.proposals) if (now - at > PROPOSAL_MS) target.proposals.delete(who);
        target.proposals.delete(c.member.id);
        target.proposals.set(c.member.id, now);
        while (target.proposals.size > MAX_PROPOSALS) target.proposals.delete(target.proposals.keys().next().value!);
        const chain = chainInfo(m.chain);
        this.send(target, {
          t: "proposal",
          from: c.member.id,
          name: c.member.name,
          stage: c.member.stage,
          line: c.member.line,
          ...(chain ? { chain } : {}),
        });
        return;
      }
      case "answer": {
        const proposer = this.peer(c, m.to);
        if (!proposer) return;
        const at = c.proposals.get(proposer.member.id);
        // only an answer to a real, recent proposal goes through
        if (at === undefined || Date.now() - at > PROPOSAL_MS) return;
        c.proposals.delete(proposer.member.id);
        const yes = m.yes === true;
        const chain = yes ? chainInfo(m.chain) : undefined;
        // the card once per change, as an ask sends it; after that the proposer's game uses the one it kept (A77)
        let card: { card: string } | { cardUnchanged: true } | { cardUnavailable: true } | Record<string, never> = {};
        if (yes) {
          // a card the rooms could not keep is said to be unavailable, never sent as some other card (P10)
          if (c.cardUnkept) card = { cardUnavailable: true };
          else if (proposer.seen.get(c.member.id) === c.cardVersion) card = { cardUnchanged: true };
          else {
            this.sentCard(proposer, c.member.id, c.cardVersion);
            card = { card: c.card ?? "[]" };
          }
        }
        this.send(proposer, {
          t: "answer",
          from: c.member.id,
          name: c.member.name,
          yes,
          ...(yes ? { line: c.member.line, stage: c.member.stage, ...card } : {}),
          ...(chain ? { chain } : {}),
        });
        return;
      }
      case "ask": {
        if (!c.space || typeof m.to !== "string") return;
        const target = [...(this.spaces.get(c.space) ?? [])].find((o) => o.member.id === m.to && o !== c);
        if (!target) return;
        // a few asks a minute, per connection and per address (A61)
        const now = Date.now();
        c.asks = c.asks.filter((t) => now - t < 60_000);
        if (c.asks.length >= this.limits.asksPerConnection || !this.askers.take(c.address)) return;
        c.asks.push(now);
        // the whole card once per change of it; after that a short answer, and the game keeps the card it has (A61)
        const about = {
          t: "card",
          id: target.member.id,
          name: target.member.name,
          line: target.member.line,
          stage: target.member.stage,
        };
        // a card the rooms could not keep is said to be unavailable, each time it is asked for (P10)
        if (target.cardUnkept) this.send(c, { ...about, unavailable: true });
        else if (c.seen.get(target.member.id) === target.cardVersion) this.send(c, { ...about, unchanged: true });
        else if (!c.cardWaiting) {
          // no second card is queued behind one still going out (A143); a later ask brings it
          this.sentCard(c, target.member.id, target.cardVersion);
          c.cardWaiting = true;
          this.send(c, { ...about, lessons: target.card ?? "[]" }, () => (c.cardWaiting = false));
        }
        this.send(target, { t: "asked", from: c.member.id, name: c.member.name });
        return;
      }
      case "say": {
        if (!c.space) return;
        const text = clean(m.text, SAY_MAX);
        if (!text || BLOCKED.test(text)) return;
        this.broadcast(c.space, { t: "say", id: c.member.id, text });
        return;
      }
      default:
    }
  }
}

/**
 * The visitor's address: Cloudflare's header (the server listens only behind the tunnel), else the socket's, keyed as
 * every HTTP limit keys it (`callerOf`): an IPv6 caller is its /64, a mapped IPv4 its IPv4 (A74).
 */
export function addressOf(req: IncomingMessage): string {
  const cf = req.headers["cf-connecting-ip"];
  // a header sent twice is not one address
  return callerFrom(Array.isArray(cf) ? "" : cf, req.socket.remoteAddress);
}

/** Attaches live rooms to an HTTP server at /live, accepting only allowed origins and a few connections per address. */
export function attachLive(
  server: {
    on(
      event: "upgrade",
      cb: (req: IncomingMessage, socket: import("node:stream").Duplex, head: Buffer) => void,
    ): unknown;
  },
  rooms: LiveRooms,
  origins: string[],
): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_CARD_FRAME });
  const held = new Map<string, number>();
  // a /48 holds at most PREFIX_SHARE addresses' worth, so one network cannot take every connection (A112)
  const network = new Map<string, number>();
  const count = (map: Map<string, number>, key: string, by: number) => {
    const n = (map.get(key) ?? 0) + by;
    if (n > 0) map.set(key, n);
    else map.delete(key);
  };
  let total = 0;
  server.on("upgrade", (req, socket, head) => {
    const url = req.url ?? "";
    const origin = req.headers.origin ?? "";
    if (!url.startsWith("/live") || (origin && !origins.includes(origin))) {
      socket.destroy();
      return;
    }
    const address = addressOf(req);
    const prefix = prefixOf(address);
    if (
      (held.get(address) ?? 0) >= MAX_PER_ADDRESS ||
      (prefix !== null && (network.get(prefix) ?? 0) >= MAX_PER_ADDRESS * PREFIX_SHARE) ||
      total >= MAX_CONNECTIONS
    ) {
      socket.end("HTTP/1.1 429 Too Many Requests\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
      return;
    }
    count(held, address, 1);
    if (prefix !== null) count(network, prefix, 1);
    total++;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      total--;
      count(held, address, -1);
      if (prefix !== null) count(network, prefix, -1);
    };
    socket.once("close", release);
    wss.handleUpgrade(req, socket, head, (ws) => rooms.handle(ws, address));
  });
  return wss;
}
