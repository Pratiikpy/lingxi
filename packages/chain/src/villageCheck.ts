/**
 * Row V: anyone can check a village week without trusting Lingxi's server. Given the week's tally file and what
 * VillageBook recorded for it, and the lessons Sprout had before, it checks that
 *
 *   1. the file's SHA-256 is the hash VillageBook holds for that week;
 *   2. the file is LX-VILLAGE/1, for that week;
 *   3. every proposal and every vote is signed by the voter key it names, for this week and this act, and carries the
 *      very rule or choice the file lists; a vote marked verified also carries a signature by the keeper it names;
 *   4. one vote per voter key, and one verified vote per pet;
 *   5. counting the votes again gives the file's counts and its winner;
 *   6. the lessons after the week follow from the winner (newest first, the oldest leaving past 24).
 *
 * A signature is checked at the moment it was made, not now. What it cannot check: that a keeper kept the pet at the
 * moment of the vote (the server read PetRegistry.isKeeper then); the file says which votes rest on that.
 */
import type { Rule } from "@lingxi/brain";
import { cleanVillageRule, countVotes, nextLessons, tallySha256, voteOpens, weekClose, weekStart } from "@lingxi/game";
import { type SignedVillage, checkVillage } from "./villageAuth";

export interface TallyProposal {
  id: string;
  rule: Rule;
  by: string;
  at: number;
  signature: string;
}
export interface TallyVote {
  voter: string;
  proposal: string;
  verified: boolean;
  at: number;
  signature: string;
  keeper?: string;
  petId?: string;
}
export interface Tally {
  format: string;
  week: number;
  label: string;
  rule: string;
  proposals: TallyProposal[];
  votes: TallyVote[];
  result: { counts: Record<string, { votes: number; verified: number }>; winner: string | null };
}

export type WeekProblem =
  | { kind: "hash"; recorded: string; file: string }
  | { kind: "format" }
  | { kind: "week"; file: number }
  | { kind: "proposal"; id: string; why: string }
  | { kind: "vote"; voter: string; why: string }
  | { kind: "doubleVote"; voter: string }
  | { kind: "doublePet"; petId: string }
  | { kind: "count"; file: string; recount: string }
  | { kind: "notCanonical" }
  | { kind: "time"; who: string; why: string }
  | { kind: "duplicate"; what: "proposal" | "nonce"; id: string }
  | { kind: "tooMany"; who: string };

export interface WeekCheck {
  ok: boolean;
  problems: WeekProblem[];
  tally: Tally | null;
  winner: Rule | null;
  lessons: Rule[];
  left: Rule | null;
  /** votes whose "verified" mark rests on the server's read of PetRegistry at the time */
  keeperReads: number;
}

const lower = (a: string) => a.toLowerCase();

/** How far the moment the server noted may be from the moment signed: a signature lives ten minutes (villageAuth). */
const SIGNED_WITHIN_MS = 11 * 60_000;
/** The board's own caps (services/api village.ts): two proposals a key, forty open. */
const PROPOSALS_PER_KEY = 2;
const OPEN_PROPOSALS = 40;

/** JSON with keys sorted at every depth: the tally file is written so, a signed payload is not. */
const sorted = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(sorted).join(",")}]`
    : v && typeof v === "object"
      ? `{${Object.keys(v)
          .sort()
          .map((k) => `${JSON.stringify(k)}:${sorted((v as Record<string, unknown>)[k])}`)
          .join(",")}}`
      : JSON.stringify(v);

/** Whether a signed rule is the listed one, as the server read it (cleaned, labels dropped). */
function sameSigned(signed: unknown, listed: Rule): boolean {
  try {
    const a = cleanVillageRule(signed);
    return sorted([a.when, a.then]) === sorted([listed.when, listed.then]);
  } catch {
    return false;
  }
}

async function signedAt(raw: string, kind: "propose" | "vote", week: number, signer: string) {
  const bare = { body: null, keeper: null, time: 0, nonce: "" };
  let s: SignedVillage;
  try {
    s = JSON.parse(raw) as SignedVillage;
  } catch {
    return { why: "its signature is not readable", ...bare };
  }
  const c = await checkVillage(s, (s.auth?.time ?? 0) * 1000);
  if (!c.ok) return { why: `its signature does not check (${c.reason})`, ...bare };
  if (s.kind !== kind) return { why: `it was signed as a ${s.kind}`, ...bare };
  if (s.week !== week) return { why: `it was signed for week ${s.week}`, ...bare };
  if (lower(c.voter) !== lower(signer)) return { why: "another key signed it", ...bare };
  let body: Record<string, unknown> | null = null;
  try {
    body = JSON.parse(s.payload) as Record<string, unknown>;
  } catch {
    return { why: "its signed payload is not readable", ...bare };
  }
  return {
    why: null,
    body,
    keeper: c.keeper,
    time: s.auth.time * 1000,
    nonce: `${lower(s.auth.signer)}:${s.auth.nonce}`,
  };
}

/** Checks one week; `before` is Sprout's lessons before it (newest first), from the weeks already checked. */
export async function checkVillageWeek(
  file: string,
  recorded: { week: number; tally: string },
  before: readonly Rule[],
): Promise<WeekCheck> {
  const problems: WeekProblem[] = [];
  const sha = tallySha256(file);
  if (lower(sha) !== lower(recorded.tally)) problems.push({ kind: "hash", recorded: recorded.tally, file: sha });
  let t: Tally;
  try {
    t = JSON.parse(file) as Tally;
  } catch {
    return {
      ok: false,
      problems: [...problems, { kind: "format" }],
      tally: null,
      winner: null,
      lessons: [...before],
      left: null,
      keeperReads: 0,
    };
  }
  if (t.format !== "LX-VILLAGE/1" || !Array.isArray(t.proposals) || !Array.isArray(t.votes))
    return {
      ok: false,
      problems: [...problems, { kind: "format" }],
      tally: null,
      winner: null,
      lessons: [...before],
      left: null,
      keeperReads: 0,
    };
  if (t.week !== recorded.week) problems.push({ kind: "week", file: t.week });
  // the file is exactly its canonical form, so no reader can take it two ways (duplicate keys, other spacing)
  if (sorted(JSON.parse(file)) !== file) problems.push({ kind: "notCanonical" });
  /** a moment the server noted must sit in its window and within a signature's lifetime of when it was signed */
  const within = (who: string, at: number, signed: number, from: number, to: number, what: string) => {
    if (!(at >= from && at < to)) problems.push({ kind: "time", who, why: `${what} noted outside its window` });
    else if (Math.abs(at - signed) > SIGNED_WITHIN_MS)
      problems.push({ kind: "time", who, why: `${what} noted far from when it was signed` });
  };
  const nonces = new Set<string>();
  const nonceOnce = (n: string) => {
    if (!n) return;
    if (nonces.has(n)) problems.push({ kind: "duplicate", what: "nonce", id: n });
    nonces.add(n);
  };
  const ids = new Set<string>();
  const perKey = new Map<string, number>();
  if (t.proposals.length > OPEN_PROPOSALS) problems.push({ kind: "tooMany", who: "the board" });

  for (const p of t.proposals) {
    const s = await signedAt(p.signature, "propose", t.week, p.by);
    if (ids.has(p.id)) problems.push({ kind: "duplicate", what: "proposal", id: p.id });
    ids.add(p.id);
    const mine = (perKey.get(lower(p.by)) ?? 0) + 1;
    perKey.set(lower(p.by), mine);
    if (mine > PROPOSALS_PER_KEY) problems.push({ kind: "tooMany", who: p.by });
    nonceOnce(s.nonce);
    if (!s.why) within(p.id, p.at, s.time, weekStart(t.week), voteOpens(t.week), "a proposal");
    if (s.why) problems.push({ kind: "proposal", id: p.id, why: s.why });
    else if (!s.body || !sameSigned(s.body.rule, p.rule))
      problems.push({ kind: "proposal", id: p.id, why: "the rule listed is not the rule signed" });
  }
  const voters = new Set<string>();
  const pets = new Set<string>();
  let keeperReads = 0;
  for (const v of t.votes) {
    const s = await signedAt(v.signature, "vote", t.week, v.voter);
    nonceOnce(s.nonce);
    if (!s.why) within(v.voter, v.at, s.time, voteOpens(t.week), weekClose(t.week), "a vote");
    if (s.why) problems.push({ kind: "vote", voter: v.voter, why: s.why });
    else if (s.body?.proposal !== v.proposal)
      problems.push({ kind: "vote", voter: v.voter, why: "the choice listed is not the choice signed" });
    else if (v.verified) {
      if (!s.keeper || !v.keeper || lower(s.keeper) !== lower(v.keeper))
        problems.push({ kind: "vote", voter: v.voter, why: "marked verified without its keeper's signature" });
      else if (
        typeof s.body.petId !== "string" ||
        !/^(0|[1-9]\d{0,19})$/.test(s.body.petId) ||
        (v.petId !== undefined && v.petId !== s.body.petId)
      )
        problems.push({ kind: "vote", voter: v.voter, why: "the pet listed is not the pet signed" });
      else keeperReads++;
    }
    if (voters.has(lower(v.voter))) problems.push({ kind: "doubleVote", voter: v.voter });
    voters.add(lower(v.voter));
    const pet = v.verified && s.body ? String(s.body.petId) : null;
    if (pet !== null) {
      if (pets.has(pet)) problems.push({ kind: "doublePet", petId: pet });
      pets.add(pet);
    }
  }

  const again = countVotes(t.proposals, t.votes);
  const a = sorted(again);
  const b = sorted({ counts: t.result?.counts, winner: t.result?.winner });
  if (a !== b) problems.push({ kind: "count", file: b, recount: a });
  const winner = t.proposals.find((p) => p.id === again.winner)?.rule ?? null;
  const after = winner ? nextLessons(before, winner) : { lessons: [...before], left: null };
  return {
    ok: problems.length === 0,
    problems,
    tally: t,
    winner,
    lessons: after.lessons,
    left: after.left,
    keeperReads,
  };
}
