/**
 * Row V, the village pet (BUILD-STATUS 399): the village's routes.
 *
 *   GET  /api/village              this week: its phase and close, the proposals with their counts, the brain's lessons
 *   GET  /api/village/history      every closed week: its circuit, its tally's hash, its records on chain and on TapeRelay
 *   GET  /api/village/tally/:week  a frozen week's tally file, exactly as hashed into VillageBook
 *   POST /api/village/hello        a signed first look: the server notes the voter key (it may vote two days later)
 *   POST /api/village/propose      a signed proposal: one rule
 *   POST /api/village/vote         a signed vote; with a keeper's signature and PetRegistry.isKeeper, a verified vote
 *   POST /api/village/care         a signed visit, feed or pet for Sprout: once a day each per voter key
 *
 * Every write is signed by the player's voter key (villageAuth.ts), fresh and never replayed, for this week and this
 * act, and limited per address. An expected refusal (a closed phase, a duplicate, a key too new) answers 200 with its
 * reason, as the season's do, so the game shows its own words; a request that is not one answers 400.
 */
import { type Context, Hono } from "hono";
import { type SignedVillage, checkVillage } from "@lingxi/chain";
import { VILLAGE_CARE, type VillageCare, cleanVillageRule, villageWeek, weekStart } from "@lingxi/game";
import { clientIp } from "../clientIp";
import { codeOf } from "../pseudonym";
import { RateLimiter } from "../limit";
import type { VillageStore } from "../village";
import { busy } from "./play";

/** How long a nonce is kept: as long as a signed request may be used (villageAuth's ten minutes), and a margin. */
const NONCE_KEEP_MS = 11 * 60_000;
/** Signed requests one voter key may send while its nonces are kept: enough for a player, too few to fill the book. */
const PER_KEY = 30;
/** A pet's number as the chain writes it: no leading zeros, so one pet is one string. */
const PET_ID = /^(0|[1-9]\d{0,19})$/;

/**
 * The village's nonces: kept per voter key (so one key's flood never crowds out another's), each key held to
 * PER_KEY at a time, and the whole book bounded; a request is refused as replayed only by its own key's nonces.
 */
export function createVillageNonces(cap = 200_000, perKey = PER_KEY) {
  const seen = new Map<string, number>();
  const byKey = new Map<string, number[]>();
  return {
    use(signer: string, nonce: string, until: number, now: number): boolean | "full" {
      const k = signer.toLowerCase();
      const mine = (byKey.get(k) ?? []).filter((t) => t > now);
      if (mine.length >= perKey) return "full";
      if (seen.size >= cap) for (const [n, t] of seen) if (t < now) seen.delete(n);
      if (seen.size >= cap) return "full";
      const key = `${k}:${nonce}`;
      if (seen.has(key)) return false;
      seen.set(key, until);
      byKey.set(k, [...mine, until]);
      return true;
    },
  };
}

export interface VillageDeps {
  now?: () => number;
  /** PetRegistry.isKeeper on X Layer; without it, no vote can be verified */
  isKeeper?: (petId: string, who: `0x${string}`) => Promise<boolean>;
  writes?: RateLimiter;
}

/**
 * Each signature check's refusal (HB1-8). A signature that does not check, the voter's or the keeper's, is 401 as on the
 * relay and sponsor routes: no player meets one, so a script keying on the status never takes a forged vote as taken. A
 * request sent too slowly is normal play (the green shows "That took too long to send"), so it stays 200 with its
 * reason (A39, B9); a body not shaped as a signed request is 400.
 */
export const VILLAGE_CHECK_STATUS: Record<"malformed" | "expired" | "badSignature" | "badKeeper", 200 | 400 | 401> = {
  malformed: 400,
  expired: 200,
  badSignature: 401,
  badKeeper: 401,
};

export function withVillage(app: Hono, store: VillageStore, deps: VillageDeps = {}): Hono {
  const now = deps.now ?? Date.now;
  const writes = deps.writes ?? new RateLimiter(60, 3_600_000);
  const nonces = createVillageNonces();
  // the wider network is held to its own share, so one IPv6 /48 cannot pass as thousands of callers
  const networks = new RateLimiter(240, 3_600_000);

  /** Reads and checks a signed request; answers the refusal itself, or gives back the request and its signers. */
  async function signed(
    c: Context,
    kind: "hello" | "propose" | "vote" | "care",
  ): Promise<Response | { s: SignedVillage; voter: string; keeper: string | null; body: Record<string, unknown> }> {
    const caller = clientIp(c);
    // the store keeps only codes made with the server's own key (pseudonym.ts, P6a), never a network address
    const coded = codeOf(caller);
    if (!writes.take(caller) || !networks.take(coded.net ?? coded.by)) return busy(c);
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ ok: false, reason: "invalid" }, 400);
    }
    const t = now();
    const check = await checkVillage(raw, t);
    if (!check.ok) return c.json({ ok: false, reason: check.reason }, VILLAGE_CHECK_STATUS[check.reason]);
    const s = raw as SignedVillage;
    if (s.kind !== kind) return c.json({ ok: false, reason: "wrongAct" });
    if (s.week !== villageWeek(t).no) return c.json({ ok: false, reason: "wrongWeek" });
    const fresh = nonces.use(s.auth.signer, s.auth.nonce, t + NONCE_KEEP_MS, t);
    if (fresh === "full") return busy(c);
    if (!fresh) return c.json({ ok: false, reason: "replayed" });
    let body: unknown;
    try {
      body = JSON.parse(s.payload);
    } catch {
      return c.json({ ok: false, reason: "invalid" }, 400);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) return c.json({ ok: false, reason: "invalid" }, 400);
    // a key past its address's three new ones today may still care for Sprout; proposing and voting wait for a later day
    if (!store.seen(check.voter, coded.by, coded.net ?? coded.by) && kind !== "care")
      return c.json({ ok: false, reason: "newKeysToday" });
    return { s, voter: check.voter, keeper: check.keeper, body: body as Record<string, unknown> };
  }

  // every read is public and readable from any origin: the on-chain copy, the landing and the proof page read it from
  // other origins, as /api/numbers is
  app.get("/api/village", (c) => {
    c.header("access-control-allow-origin", "*");
    c.header("Cache-Control", "no-store");
    const voter = c.req.query("voter");
    if (voter !== undefined && !/^0x[0-9a-fA-F]{40}$/.test(voter)) return c.json({ ok: false, reason: "invalid" }, 400);
    return c.json({ ...store.view(), ...(voter ? { me: store.mine(voter) } : {}) });
  });

  app.get("/api/village/history", (c) => {
    c.header("access-control-allow-origin", "*");
    c.header("Cache-Control", "no-store");
    return c.json({
      weeks: store.history().map((h) => ({
        week: h.week,
        label: villageWeek(weekStart(h.week)).label,
        sha: h.closing.sha,
        winner: h.closing.winner,
        circuitId: h.closing.circuitId ?? null,
        tapeTx: h.closing.tapeTx ?? null,
        recordTx: h.closing.recordTx ?? null,
        manifest: h.closing.manifest ?? null,
        lessons: h.closing.lessons ?? [],
        left: h.closing.left ?? null,
        proposals: h.proposals,
        votes: h.votes,
        verified: h.verified,
        voters: h.voters,
      })),
    });
  });

  app.get("/api/village/tally/:week", (c) => {
    c.header("access-control-allow-origin", "*");
    const week = Number(c.req.param("week"));
    if (!Number.isSafeInteger(week) || week < 0) return c.json({ ok: false, reason: "invalid" }, 400);
    const tally = store.closing(week)?.tally;
    if (!tally) return c.json({ ok: false, reason: "notFrozen" }, 404);
    c.header("Cache-Control", "public, max-age=3600");
    c.header("content-type", "application/json; charset=utf-8");
    return c.body(tally);
  });

  app.post("/api/village/hello", async (c) => {
    const r = await signed(c, "hello");
    if (r instanceof Response) return r;
    return c.json({ ok: true });
  });

  app.post("/api/village/propose", async (c) => {
    const r = await signed(c, "propose");
    if (r instanceof Response) return r;
    let rule;
    try {
      rule = cleanVillageRule(r.body.rule);
    } catch (e) {
      return c.json({ ok: false, reason: "invalid", detail: (e as Error).message }, 400);
    }
    return c.json(store.propose(r.voter, rule, JSON.stringify(r.s)));
  });

  app.post("/api/village/care", async (c) => {
    const r = await signed(c, "care");
    if (r instanceof Response) return r;
    const what = r.body.care;
    if (typeof what !== "string" || !VILLAGE_CARE.includes(what as VillageCare))
      return c.json({ ok: false, reason: "invalid" }, 400);
    return c.json(store.care(r.voter, what as VillageCare));
  });

  app.post("/api/village/vote", async (c) => {
    const r = await signed(c, "vote");
    if (r instanceof Response) return r;
    const proposal = r.body.proposal;
    if (typeof proposal !== "string" || proposal.length > 64) return c.json({ ok: false, reason: "invalid" }, 400);
    let kept: { petId: string; keeper: string } | null = null;
    // a vote says it is a kept pet's only with its keeper's signature, and the chain must agree
    if (r.keeper) {
      const petId = r.body.petId;
      if (typeof petId !== "string" || !PET_ID.test(petId)) return c.json({ ok: false, reason: "invalid" }, 400);
      if (!deps.isKeeper) return c.json({ ok: false, reason: "noChain" }, 503);
      let keeps: boolean;
      try {
        keeps = await deps.isKeeper(petId, r.keeper as `0x${string}`);
      } catch {
        return c.json({ ok: false, reason: "chainUnread" });
      }
      if (!keeps) return c.json({ ok: false, reason: "notKeeper" });
      kept = { petId, keeper: r.keeper };
    }
    return c.json(store.vote(r.voter, proposal, kept, JSON.stringify(r.s)));
  });

  return app;
}
