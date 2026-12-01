/**
 * Row V, the village pet (BUILD-STATUS 399): the server's store of the village. It keeps each week's proposals and
 * votes as they arrived (with their signed requests, for the public tally file), the voter keys it has seen and when,
 * the village brain's lessons, and its history. The rules of the week, the count and the tally file are @lingxi/game's
 * (village.ts), shared with the game and anyone's recount.
 *
 * Limits against farming: a voter key votes only once the server has known it two days; an address brings at most
 * three new keys a day; one vote per key a week, and one verified vote per pet a week; two proposals per key a week and
 * forty open at once. Written with durable.ts, so a crash never loses the file.
 *
 * A week's close is kept as the steps it has finished (frozen, taped out, recorded, stored), so the close job resumes
 * where it stopped and never repeats a step that spends.
 */
import type { Rule } from "@lingxi/brain";
import {
  type TallyInput,
  checkProposal,
  countVotes,
  nextLessons,
  tallyFile,
  tallySha256,
  VILLAGE_CARE,
  type TownToday,
  type VillageCare,
  villageDay,
  villagePhase,
  voteOpens,
  villageWeek,
  weekClose,
  weekStart,
} from "@lingxi/game";
import { createHash } from "node:crypto";
import { loadJson, saveJson } from "./durable";

const DAY = 86_400_000;
/** A voter key may vote once the server has known it this long. */
export const KNOWN_BEFORE_VOTING = 2 * DAY;
/** New voter keys one address may bring in a day. */
export const NEW_KEYS_PER_ADDRESS = 3;
/** New voter keys a wider network (an IPv6 /48, the size one customer is given) may bring in a day. */
export const NEW_KEYS_PER_NETWORK = 12;
/** Proposals one key may make in a week, and how many may be open at once. */
export const PROPOSALS_PER_KEY = 2;
export const OPEN_PROPOSALS = 40;

interface Proposal {
  id: string;
  rule: Rule;
  by: string;
  at: number;
  signature: string;
}
interface Vote {
  voter: string;
  proposal: string;
  verified: boolean;
  petId?: string;
  keeper?: string;
  at: number;
  signature: string;
}
export interface Closing {
  /** the week's tally file, frozen at the close */
  tally?: string;
  sha?: `0x${string}`;
  winner?: string | null;
  /** the brain's lessons after this week (unchanged when no one won) */
  lessons?: Rule[];
  left?: Rule | null;
  /** the circuit taped out for this week's brain, and the transaction */
  circuitId?: string;
  tapeTx?: string;
  /** the block at which this week's tape-out began: where to look for a circuit already minted after a crash */
  tapeFrom?: string;
  /** VillageBook's record of the week */
  recordTx?: string;
  /** the tally file on TapeRelay */
  manifest?: string;
  done?: boolean;
}
interface Week {
  proposals: Proposal[];
  votes: Vote[];
  closing?: Closing;
}
interface State {
  v: 1;
  weeks: Record<string, Week>;
  /** voter key (lower case) → when the server first saw it */
  voters: Record<string, number>;
  /**
   * keys that came when their address had already brought three new ones that day (a shared network: a school, a
   * mobile carrier) → when first seen. They may come by, feed and pet Sprout and read the board, but not propose or vote
   * until a later day with room on their address, when they are met as any key is
   */
  capped?: Record<string, number>;
  /** "code|day" → new keys that network brought that day (the code of its address or /48, never the address) */
  newKeys: Record<string, number>;
  /** the village brain's lessons now, newest first */
  lessons: Rule[];
  /** the brain's circuit now, once one has been taped out */
  circuitId?: string;
  /** Beijing day → which voter keys came by, fed and petted Sprout that day (the last week's days are kept) */
  care?: Record<string, Record<VillageCare, string[]>>;
}

export interface VillageView {
  week: number;
  label: string;
  phase: "propose" | "vote" | "closed";
  /** the server's clock, so a game signs and counts down by it */
  now: number;
  opened: number;
  votes: number;
  closes: number;
  proposals: { id: string; rule: Rule; at: number; votes: number; verified: number }[];
  lessons: Rule[];
  circuitId: string | null;
  /** the town's care for Sprout today */
  today: TownToday;
  /** this week's close has finished: Sprout has learned its winner (or kept its brain) */
  learned: boolean;
}

export type CareResult = { ok: true; today: TownToday } | { ok: false; reason: "unknown" | "already" };

/** How many days of care the store keeps. */
const CARE_DAYS = 8;

/** One voter key's place in this week: from when it may vote, its proposals, its vote. */
export interface VillageMine {
  /** what this key has done for Sprout today */
  cared: VillageCare[];
  /** met when its address had brought its three new keys that day: it may care for Sprout, not propose or vote yet */
  capped: boolean;
  seen: number | null;
  votesFrom: number | null;
  proposed: string[];
  voted: { proposal: string; verified: boolean } | null;
}

export type ProposeResult =
  | { ok: true; id: string; gates: number }
  | {
      ok: false;
      reason: "notProposing" | "unknown" | "tooMany" | "full" | "duplicate" | "invalid" | "tooBig";
      detail?: string;
    };

export type VoteResult =
  | { ok: true; verified: boolean }
  | { ok: false; reason: "notVoting" | "unknown" | "tooNew" | "voted" | "petVoted" | "noProposal" };

const empty = (): State => ({ v: 1, weeks: {}, voters: {}, newKeys: {}, lessons: [] });

export function createVillageStore(file: string, now: () => number = Date.now) {
  const loaded = loadJson(file);
  if (loaded.state === "damaged") throw new Error(`the village store ${file} cannot be read; it was kept aside`);
  const state: State = loaded.state === "ok" ? (loaded.value as State) : empty();
  const save = () => saveJson(file, state);
  const weekOf = (no: number): Week => (state.weeks[no] ??= { proposals: [], votes: [] });
  const key = (a: string) => a.toLowerCase();
  const todayAt = (at: number): TownToday => {
    const day = state.care?.[villageDay(at)];
    return { came: day?.visit.length ?? 0, fed: day?.feed.length ?? 0, petted: day?.pet.length ?? 0 };
  };

  return {
    /** Notes a voter key on any signed request; false when its address has brought too many new keys today. */
    seen(voter: string, address: string, network: string = address): boolean {
      const k = key(voter);
      if (state.voters[k] !== undefined) return true;
      const slot = `${address}|${Math.floor(now() / DAY)}`;
      const wide = `${network}|${Math.floor(now() / DAY)}|net`;
      if ((state.newKeys[slot] ?? 0) >= NEW_KEYS_PER_ADDRESS || (state.newKeys[wide] ?? 0) >= NEW_KEYS_PER_NETWORK) {
        state.capped ??= {};
        if (state.capped[k] === undefined) {
          state.capped[k] = now();
          save();
        }
        return false;
      }
      state.newKeys[slot] = (state.newKeys[slot] ?? 0) + 1;
      if (network !== address) state.newKeys[wide] = (state.newKeys[wide] ?? 0) + 1;
      state.voters[k] = now();
      if (state.capped?.[k] !== undefined) delete state.capped[k];
      // old days' counts are let go
      const today = Math.floor(now() / DAY);
      for (const s of Object.keys(state.newKeys)) if (Number(s.split("|")[1]) < today - 1) delete state.newKeys[s];
      save();
      return true;
    },

    propose(voter: string, rule: Rule, signature: string): ProposeResult {
      const t = now();
      if (villagePhase(t) !== "propose") return { ok: false, reason: "notProposing" };
      const k = key(voter);
      if (state.voters[k] === undefined) return { ok: false, reason: "unknown" };
      const w = weekOf(villageWeek(t).no);
      if (w.proposals.filter((p) => p.by === k).length >= PROPOSALS_PER_KEY) return { ok: false, reason: "tooMany" };
      if (w.proposals.length >= OPEN_PROPOSALS) return { ok: false, reason: "full" };
      const check = checkProposal(
        rule,
        state.lessons,
        w.proposals.map((p) => p.rule),
      );
      if (!check.ok) return { ok: false, reason: check.reason, detail: check.detail };
      const id = createHash("sha256")
        .update(`${k}|${t}|${JSON.stringify(rule)}`)
        .digest("hex")
        .slice(0, 12);
      w.proposals.push({ id, rule, by: k, at: t, signature });
      save();
      return { ok: true, id, gates: check.gates };
    },

    vote(
      voter: string,
      proposal: string,
      kept: { petId: string; keeper: string } | null,
      signature: string,
    ): VoteResult {
      const t = now();
      if (villagePhase(t) !== "vote") return { ok: false, reason: "notVoting" };
      const k = key(voter);
      const first = state.voters[k];
      if (first === undefined) return { ok: false, reason: "unknown" };
      if (t - first < KNOWN_BEFORE_VOTING) return { ok: false, reason: "tooNew" };
      const w = weekOf(villageWeek(t).no);
      if (!w.proposals.some((p) => p.id === proposal)) return { ok: false, reason: "noProposal" };
      if (w.votes.some((v) => v.voter === k)) return { ok: false, reason: "voted" };
      if (kept && w.votes.some((v) => v.verified && v.petId !== undefined && BigInt(v.petId) === BigInt(kept.petId)))
        return { ok: false, reason: "petVoted" };
      w.votes.push({
        voter: k,
        proposal,
        verified: !!kept,
        ...(kept ? { petId: BigInt(kept.petId).toString(), keeper: key(kept.keeper) } : {}),
        at: t,
        signature,
      });
      save();
      return { ok: true, verified: !!kept };
    },

    view(at = now()): VillageView {
      const { no, label } = villageWeek(at);
      const w = state.weeks[no] ?? { proposals: [], votes: [] };
      const { counts } = countVotes(w.proposals, w.votes);
      return {
        week: no,
        label,
        phase: villagePhase(at),
        now: at,
        opened: weekStart(no),
        votes: voteOpens(no),
        closes: weekClose(no),
        proposals: w.proposals.map((p) => ({
          id: p.id,
          rule: p.rule,
          at: p.at,
          ...(counts[p.id] ?? { votes: 0, verified: 0 }),
        })),
        lessons: state.lessons,
        circuitId: state.circuitId ?? null,
        today: todayAt(at),
        learned: !!w.closing?.done,
      };
    },

    /** The town's care for Sprout on the day `at` falls in. */
    today(at = now()): TownToday {
      return todayAt(at);
    },

    /** A key comes by, feeds or pets Sprout: once a day each. */
    care(voter: string, what: VillageCare): CareResult {
      const t = now();
      const k = key(voter);
      if (state.voters[k] === undefined && state.capped?.[k] === undefined) return { ok: false, reason: "unknown" };
      const d = villageDay(t);
      state.care ??= {};
      const day = (state.care[d] ??= { visit: [], feed: [], pet: [] });
      if (day[what].includes(k)) return { ok: false, reason: "already" };
      day[what].push(k);
      for (const old of Object.keys(state.care)) if (Number(old) <= d - CARE_DAYS) delete state.care[old];
      save();
      return { ok: true, today: todayAt(t) };
    },

    /** A voter key's place in this week. */
    mine(voter: string, at = now()): VillageMine {
      const k = key(voter);
      const first = state.voters[k];
      const w = state.weeks[villageWeek(at).no] ?? { proposals: [], votes: [] };
      const v = w.votes.find((x) => x.voter === k);
      const day = state.care?.[villageDay(at)];
      return {
        cared: VILLAGE_CARE.filter((c) => day?.[c].includes(k)),
        capped: first === undefined && state.capped?.[k] !== undefined,
        seen: first ?? null,
        votesFrom: first === undefined ? null : first + KNOWN_BEFORE_VOTING,
        proposed: w.proposals.filter((p) => p.by === k).map((p) => p.id),
        voted: v ? { proposal: v.proposal, verified: v.verified } : null,
      };
    },

    /** The weeks whose voting has closed and whose close is not done, oldest first. */
    toClose(at = now()): number[] {
      return Object.keys(state.weeks)
        .map(Number)
        .filter((no) => at >= weekClose(no) && !state.weeks[no]?.closing?.done)
        .sort((a, b) => a - b);
    },

    /** Freezes a week at its close: its tally file and its hash, the winner, the lessons after it. Once only. */
    freeze(no: number): Closing {
      const w = weekOf(no);
      if (w.closing?.tally) return w.closing;
      const input: TallyInput = {
        week: no,
        label: villageWeek(weekStart(no)).label,
        proposals: w.proposals,
        votes: w.votes.map((v) => ({
          voter: v.voter,
          proposal: v.proposal,
          verified: v.verified,
          at: v.at,
          signature: v.signature,
          ...(v.keeper ? { keeper: v.keeper } : {}),
          ...(v.petId ? { petId: v.petId } : {}),
        })),
      };
      const tally = tallyFile(input);
      const winnerId = countVotes(w.proposals, w.votes).winner;
      const won = w.proposals.find((p) => p.id === winnerId)?.rule;
      const after = won ? nextLessons(state.lessons, won) : { lessons: state.lessons, left: null };
      w.closing = { tally, sha: tallySha256(tally), winner: winnerId, lessons: after.lessons, left: after.left };
      save();
      return w.closing;
    },

    /** Records a finished step of a week's close. */
    step(no: number, done: Partial<Closing>): Closing {
      const w = weekOf(no);
      w.closing = { ...w.closing, ...done };
      if (done.done && w.closing.lessons) {
        state.lessons = w.closing.lessons;
        if (w.closing.circuitId) state.circuitId = w.closing.circuitId;
      }
      save();
      return w.closing;
    },

    closing(no: number): Closing | null {
      return state.weeks[no]?.closing ?? null;
    },

    /** Every closed week's record, oldest first, for the history and the numbers page. */
    history(): {
      week: number;
      closing: Closing;
      proposals: number;
      votes: number;
      verified: number;
      voters: number;
    }[] {
      return Object.keys(state.weeks)
        .map(Number)
        .sort((a, b) => a - b)
        .flatMap((no) => {
          const w = state.weeks[no];
          return w?.closing?.done
            ? [
                {
                  week: no,
                  closing: w.closing,
                  proposals: w.proposals.length,
                  votes: w.votes.length,
                  verified: w.votes.filter((v) => v.verified).length,
                  voters: new Set(w.votes.map((v) => v.voter)).size,
                },
              ]
            : [];
        });
    },
  };
}

export type VillageStore = ReturnType<typeof createVillageStore>;
