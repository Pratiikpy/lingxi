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
import { cleanVillageRule, countVotes, nextLessons, tallySha256 } from "@lingxi/game";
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
  | { kind: "count"; file: string; recount: string };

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
  let s: SignedVillage;
  try {
    s = JSON.parse(raw) as SignedVillage;
  } catch {
    return { why: "its signature is not readable", body: null, keeper: null };
  }
  const c = await checkVillage(s, (s.auth?.time ?? 0) * 1000);
  if (!c.ok) return { why: `its signature does not check (${c.reason})`, body: null, keeper: null };
  if (s.kind !== kind) return { why: `it was signed as a ${s.kind}`, body: null, keeper: null };
  if (s.week !== week) return { why: `it was signed for week ${s.week}`, body: null, keeper: null };
  if (lower(c.voter) !== lower(signer)) return { why: "another key signed it", body: null, keeper: null };
  let body: Record<string, unknown> | null = null;
  try {
    body = JSON.parse(s.payload) as Record<string, unknown>;
  } catch {
    return { why: "its signed payload is not readable", body: null, keeper: null };
  }
  return { why: null, body, keeper: c.keeper };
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

  for (const p of t.proposals) {
    const s = await signedAt(p.signature, "propose", t.week, p.by);
    if (s.why) problems.push({ kind: "proposal", id: p.id, why: s.why });
    else if (!s.body || !sameSigned(s.body.rule, p.rule))
      problems.push({ kind: "proposal", id: p.id, why: "the rule listed is not the rule signed" });
  }
  const voters = new Set<string>();
  const pets = new Set<string>();
  let keeperReads = 0;
  for (const v of t.votes) {
    const s = await signedAt(v.signature, "vote", t.week, v.voter);
    if (s.why) problems.push({ kind: "vote", voter: v.voter, why: s.why });
    else if (s.body?.proposal !== v.proposal)
      problems.push({ kind: "vote", voter: v.voter, why: "the choice listed is not the choice signed" });
    else if (v.verified) {
      if (!s.keeper || !v.keeper || lower(s.keeper) !== lower(v.keeper))
        problems.push({ kind: "vote", voter: v.voter, why: "marked verified without its keeper's signature" });
      else if (s.body.petId === undefined || String(s.body.petId) !== String(v.petId ?? s.body.petId))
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
