/**
 * Row V, the village pet (BUILD-STATUS 399): the rules every side shares, so the server's count, the game's board, the
 * proof page and anyone's recount script agree to the byte.
 *
 * - The week runs Monday 00:00 to Monday 00:00 Beijing time (UTC+8): proposals Monday to Friday, votes Saturday and
 *   Sunday until 20:00, then closed until Monday (Prateek, 2026-12-01). Weeks are numbered from the Unix epoch's first
 *   Monday, so a week's number only ever grows (VillageBook records weeks in rising order).
 * - A proposal is one rule from the rule builder, cleaned from untrusted JSON and checked against the brain it would
 *   join: it must compile, fit the gate limit, and be new.
 * - The count: most votes wins; a tie goes to more verified votes (from pets kept on X Layer), then to the earlier
 *   proposal. No votes, no winner: the brain stays as it was.
 * - The village brain is the gentle starter with at most 24 lessons, newest first (the compiler takes 40 rules and the
 *   starter has 16); past 24 the oldest leaves.
 * - The tally file is canonical JSON (keys sorted at every depth), so the same week always hashes the same.
 */
import { type Program, type Rule, type Senses, compileProgram, gateCount, validateProgram } from "@lingxi/brain";
import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";
import { composeProgram, sameRule } from "./lessons";
import { weekOf } from "./season";

/** The village pet's line: its brain is the gentle starter plus what the village taught it. */
export const VILLAGE_LINE = "gentle" as const;
/** How many lessons the village brain holds: 40 rules at most, of which the starter has 16. */
export const VILLAGE_LESSONS = 24;
/**
 * The village brain's gate limit. A pet's is 500, but varied lessons cost about 27 gates each, so 24 of them come to
 * about 940; a 942-gate village brain was taped out on a fork of X Layer (2.94M gas) and runs a step for 2.2M gas
 * (2026-12-01), so 1,000 keeps every full brain of ordinary lessons and refuses an unusually large one.
 */
export const VILLAGE_MAX_GATES = 1_000;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
/** Beijing time's offset from UTC. */
const BEIJING = 8 * HOUR;
/** The Unix epoch was a Thursday; its first Monday is four days on. */
const FIRST_MONDAY = 4 * DAY;
/** Voting closes on Sunday at 20:00 Beijing time: six days and twenty hours after the week starts. */
const CLOSE_AFTER = 6 * DAY + 20 * HOUR;
/** Proposals close on Saturday at 00:00 Beijing time. */
const VOTE_FROM = 5 * DAY;

export type VillagePhase = "propose" | "vote" | "closed";

/** The week a moment falls in: its number (rising, for VillageBook) and its ISO label in Beijing time. */
export function villageWeek(ms: number): { no: number; label: string } {
  const no = Math.floor((ms + BEIJING - FIRST_MONDAY) / WEEK);
  return { no, label: weekOf(ms + BEIJING) };
}

/** When a week starts, as a UTC moment (Monday 00:00 Beijing time). */
export const weekStart = (no: number): number => no * WEEK + FIRST_MONDAY - BEIJING;

/** When a week's voting opens, as a UTC moment (Saturday 00:00 Beijing time). */
export const voteOpens = (no: number): number => weekStart(no) + VOTE_FROM;

/** When a week's voting closes, as a UTC moment (Sunday 20:00 Beijing time). */
export const weekClose = (no: number): number => weekStart(no) + CLOSE_AFTER;

/** Where a moment falls in its week. */
export function villagePhase(ms: number): VillagePhase {
  const into = ms - weekStart(villageWeek(ms).no);
  if (into < VOTE_FROM) return "propose";
  if (into < CLOSE_AFTER) return "vote";
  return "closed";
}

/** One rule from untrusted JSON, as the brain package reads rules; throws when it is not one. */
export function cleanVillageRule(v: unknown): Rule {
  if (typeof v !== "object" || v === null || Array.isArray(v))
    throw new Error("a rule is an object with when and then");
  const [rule] = validateProgram({
    version: "LX-PET/1",
    memory: [],
    rules: [v],
    otherwise: { want: 0, mood: 1 },
  }).rules;
  if (!rule) throw new Error("not a rule");
  return rule;
}

/** The village brain's program for its lessons, newest first (at most 24 are used). */
export const villageProgram = (lessons: readonly Rule[]): Program =>
  composeProgram(VILLAGE_LINE, lessons.slice(0, VILLAGE_LESSONS), 0);

export type ProposalCheck =
  | { ok: true; gates: number }
  | { ok: false; reason: "duplicate" | "invalid" | "tooBig"; detail: string };

/**
 * Whether a rule may be proposed this week: new (neither in the brain nor already proposed), and the brain it would
 * make (the rule first, then the lessons the window keeps) compiles within the gate limit.
 */
export function checkProposal(rule: Rule, lessons: readonly Rule[], proposed: readonly Rule[]): ProposalCheck {
  if (lessons.some((l) => sameRule(l, rule)) || proposed.some((p) => sameRule(p, rule)))
    return { ok: false, reason: "duplicate", detail: "already in the village brain or proposed this week" };
  let gates: number;
  try {
    gates = gateCount(compileProgram(villageProgram(nextLessons(lessons, rule).lessons)));
  } catch (e) {
    return { ok: false, reason: "invalid", detail: (e as Error).message };
  }
  if (gates > VILLAGE_MAX_GATES)
    return { ok: false, reason: "tooBig", detail: `${gates} gates; the village brain holds ${VILLAGE_MAX_GATES}` };
  return { ok: true, gates };
}

/** The lessons after a week's winner joins: first, and the oldest leaves past 24 (named, for the history). */
export function nextLessons(lessons: readonly Rule[], winner: Rule): { lessons: Rule[]; left: Rule | null } {
  const all = [winner, ...lessons];
  return { lessons: all.slice(0, VILLAGE_LESSONS), left: all[VILLAGE_LESSONS] ?? null };
}

export interface Counted {
  counts: Record<string, { votes: number; verified: number }>;
  winner: string | null;
}

/** The count: most votes, then most verified votes, then the earlier proposal (then the smaller id). */
export function countVotes(
  proposals: readonly { id: string; at: number }[],
  votes: readonly { proposal: string; verified: boolean }[],
): Counted {
  const counts: Counted["counts"] = Object.create(null) as Counted["counts"];
  for (const p of proposals) counts[p.id] = { votes: 0, verified: 0 };
  for (const v of votes) {
    const c = counts[v.proposal];
    if (!c) continue;
    c.votes++;
    if (v.verified) c.verified++;
  }
  const of = (id: string) => counts[id] ?? { votes: 0, verified: 0 };
  const ranked = proposals
    .filter((p) => of(p.id).votes > 0)
    .sort(
      (a, b) =>
        of(b.id).votes - of(a.id).votes ||
        of(b.id).verified - of(a.id).verified ||
        a.at - b.at ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  return { counts, winner: ranked[0]?.id ?? null };
}

export interface TallyInput {
  week: number;
  label: string;
  proposals: readonly { id: string; rule: Rule; by: string; at: number; signature: string }[];
  votes: readonly {
    voter: string;
    proposal: string;
    verified: boolean;
    at: number;
    signature: string;
    keeper?: string;
    /** a verified vote's pet */
    petId?: string;
  }[];
}

/** JSON with every object's keys sorted, at every depth. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v)
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return JSON.stringify(v);
}

/** The week's public tally file: everything received, the count and the rule that decided it, as canonical JSON. */
export function tallyFile(t: TallyInput): string {
  const result = countVotes(t.proposals, t.votes);
  return canonical({
    format: "LX-VILLAGE/1",
    week: t.week,
    label: t.label,
    rule: "most votes; then most verified votes; then the earlier proposal; then the smaller id",
    proposals: t.proposals,
    votes: t.votes,
    result,
  });
}

/** The SHA-256 of a tally file's text, as VillageBook records it. */
export const tallySha256 = (text: string): `0x${string}` => `0x${bytesToHex(sha256(utf8ToBytes(text)))}`;

/** The text a voter's key signs for a proposal or a vote: what, which week, the payload's hash, once, when. */
export function villageMessage(o: {
  kind: "hello" | "propose" | "vote" | "care";
  week: number;
  payload: string;
  nonce: string;
  time: number;
}): string {
  const what =
    o.kind === "vote"
      ? ["Vote in the village pet's week", "为村宠这一周投票"]
      : o.kind === "care"
        ? ["Care for the village pet today", "今天照顾村宠"]
        : o.kind === "hello"
          ? ["Meet the village board", "认识村子公告板"]
          : ["Propose a lesson for the village pet", "为村宠提一课"];
  return [
    `Lingxi · ${what[0]} · ${what[1]}`,
    `week ${o.week}`,
    `payload ${tallySha256(o.payload)}`,
    `nonce ${o.nonce}`,
    `time ${o.time}`,
    "Signing is free and sends no transaction. 签名免费，不会发送任何交易。",
  ].join("\n");
}

/** What a player may do for Sprout once a day: come by the green, feed it, pet it. */
export const VILLAGE_CARE = ["visit", "feed", "pet"] as const;
export type VillageCare = (typeof VILLAGE_CARE)[number];

/** How many keys came by, fed and petted Sprout today (a Beijing day). */
export interface TownToday {
  came: number;
  fed: number;
  petted: number;
}

/** The Beijing day a moment falls in, as a number of days since the epoch. */
export const villageDay = (ms: number): number => Math.floor((ms + BEIJING) / DAY);

/** A count of the town's care as one of four levels: none, a few, some, many. */
const level = (n: number): number => (n <= 0 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : 3);

/**
 * What Sprout senses: the town's care today and the hour, and what is being done to it now. The more the town fed it
 * the fuller it is, the more it was petted the happier; at night it is tired; when two or more came by today a friend
 * is near; `here` when this player has come by today.
 */
export function sproutSenses(t: TownToday, time: number, here: boolean, doing: VillageCare | null): Senses {
  return {
    hunger: 3 - level(t.fed),
    joy: Math.max(1, level(t.petted)),
    energy: time === 0 ? 1 : 2,
    clean: 2,
    time,
    action: doing === "feed" ? 1 : doing === "pet" ? 5 : 0,
    event: t.came >= 2 ? 1 : 0,
    owner: here ? 1 : 0,
  };
}
