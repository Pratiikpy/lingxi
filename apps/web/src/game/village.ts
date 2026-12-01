/**
 * Row V, the village pet (BUILD-STATUS 399), client side: this device's voter key, the week on the green, and the
 * signed proposals and votes. The voter key is an EVM key made here with no funds, kept in the save like the letters'
 * keys; every request is signed with it by the server's clock (the view says the time), so a device whose clock is off
 * still signs a request the server takes. A vote for a pet kept on X Layer is also signed by a keeper of that pet
 * (this device's own key when it keeps the pet, else the player's wallet), which the server checks on chain: verified.
 */
import type { Rule } from "@lingxi/brain";
import type { TownToday, VillageCare } from "@lingxi/game";
import { type SignedVillage, addKeeper, signVillage } from "@lingxi/chain";
import type { Hex } from "viem";
import { LINGXI_SITE } from "@lingxi/chain/site";
import { API_BASE } from "./apiBase";
import { viem } from "./chainClient";
import { saveWrite } from "./saveRuntime";

const KEY = "lingxi.village.v1";

export interface VillageProposal {
  id: string;
  rule: Rule;
  at: number;
  votes: number;
  verified: number;
}

export interface VillageMine {
  /** what this key has done for Sprout today */
  cared: VillageCare[];
  /** met when its network had brought three new voters that day: it may care for Sprout, not propose or vote yet */
  capped?: boolean;
  seen: number | null;
  votesFrom: number | null;
  proposed: string[];
  voted: { proposal: string; verified: boolean } | null;
}

export interface VillageView {
  week: number;
  label: string;
  phase: "propose" | "vote" | "closed";
  now: number;
  opened: number;
  votes: number;
  closes: number;
  proposals: VillageProposal[];
  lessons: Rule[];
  circuitId: string | null;
  /** the town's care for Sprout today */
  today: TownToday;
  /** this week's close has finished */
  learned?: boolean;
  me?: VillageMine;
}

export interface VillageWeek {
  week: number;
  label: string;
  sha: string | undefined;
  winner: string | null | undefined;
  circuitId: string | null;
  tapeTx: string | null;
  recordTx: string | null;
  manifest: string | null;
  lessons: Rule[];
  left: Rule | null;
  proposals: number;
  votes: number;
  verified: number;
  voters: number;
}

/** Why a request was refused, as the server says it (and "offline" when it could not be reached). */
export type VillageRefusal =
  | "offline"
  | "busy"
  | "invalid"
  | "expired"
  | "badSignature"
  | "badKeeper"
  | "replayed"
  | "wrongAct"
  | "wrongWeek"
  | "newKeysToday"
  | "notKeeper"
  | "noChain"
  | "chainUnread"
  | "notProposing"
  | "notVoting"
  | "unknown"
  | "tooMany"
  | "full"
  | "duplicate"
  | "tooBig"
  | "tooNew"
  | "voted"
  | "petVoted"
  | "noProposal"
  | "already";

/** The village is run by Lingxi's server; the on-chain (DeWEB) copy shows its board read-only and never writes. */
export const villageAvailable = () => API_BASE !== "";

/** Where the board is read from: the game's server, or for the on-chain copy the live site (open to any origin). */
const READ_BASE = API_BASE || LINGXI_SITE;

/** A key made on this visit, so it stays the same while the save cannot be written (another tab holds the game). */
let made: Hex | null = null;

/** This device's voter key, made the first time it is needed and kept in the save. */
export async function voterKey(): Promise<Hex> {
  if (made) return made;
  try {
    const raw = localStorage.getItem(KEY);
    const k = raw ? (JSON.parse(raw) as { key?: string }).key : undefined;
    if (k && /^0x[0-9a-f]{64}$/i.test(k)) return k as Hex;
  } catch {
    // unreadable: a new key below
  }
  const { generatePrivateKey } = await viem();
  const key = generatePrivateKey();
  made = key;
  try {
    saveWrite(KEY, JSON.stringify({ key }));
  } catch {
    // private mode: the key lasts for this visit
  }
  return key;
}

async function voter() {
  const { privateKeyToAccount } = await viem();
  return privateKeyToAccount(await voterKey());
}

/** The voter key's address, without making a key when there is none yet. */
export function voterAddress(): Promise<string | null> {
  try {
    if (!made && !localStorage.getItem(KEY)) return Promise.resolve(null);
  } catch {
    return Promise.resolve(null);
  }
  return voter().then((a) => a.address);
}

/** How far the server's clock is from this device's, from the last view read. */
let shift = 0;
const serverNow = () => Date.now() + shift;

/** This week on the green, with this device's place in it when it has a voter key; null when it cannot be read. */
export async function readVillage(): Promise<VillageView | null> {
  try {
    // the on-chain copy only reads, so it has no voter key to send
    const who = API_BASE ? await voterAddress() : null;
    const sent = Date.now();
    const r = await fetch(`${READ_BASE}/api/village${who ? `?voter=${who}` : ""}`, { cache: "no-store" });
    if (!r.ok) return null;
    const v = (await r.json()) as VillageView;
    // the server's clock at the middle of the round trip
    shift = v.now - Math.round((sent + Date.now()) / 2);
    return v;
  } catch {
    return null;
  }
}

/** Every closed week, newest first. */
export async function readVillageHistory(): Promise<VillageWeek[] | null> {
  try {
    const r = await fetch(`${READ_BASE}/api/village/history`, { cache: "no-store" });
    if (!r.ok) return null;
    return ((await r.json()) as { weeks: VillageWeek[] }).weeks.slice().reverse();
  } catch {
    return null;
  }
}

async function post<T extends object>(
  path: string,
  body: SignedVillage,
): Promise<({ ok: true } & T) | { ok: false; reason: VillageRefusal; detail?: string }> {
  try {
    const r = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (r.status === 429) return { ok: false, reason: "busy" };
    return (await r.json()) as ({ ok: true } & T) | { ok: false; reason: VillageRefusal; detail?: string };
  } catch {
    return { ok: false, reason: "offline" };
  }
}

/** The first signed look: the server notes this voter key, which may vote two days later. */
export async function sayHello(week: number) {
  return post<object>(
    "/api/village/hello",
    await signVillage(await voter(), "propose", week, { hello: true }, serverNow()),
  );
}

export async function proposeLesson(week: number, rule: Rule) {
  const clean: Rule = { when: rule.when, then: rule.then };
  return post<{ id: string; gates: number }>(
    "/api/village/propose",
    await signVillage(await voter(), "propose", week, { rule: clean }, serverNow()),
  );
}

/**
 * A vote; with `kept`, for a pet kept on X Layer, signed too by one of its keepers (`signer`, from chain.ts's
 * relaySigner), which makes it a verified vote once the server reads the keeping on chain.
 */
export async function voteFor(
  week: number,
  proposal: string,
  kept?: { petId: string; signer: { address: `0x${string}`; signMessage: (m: { message: string }) => Promise<Hex> } },
) {
  const body = kept ? { proposal, petId: kept.petId } : { proposal };
  const signed = await signVillage(await voter(), "vote", week, body, serverNow());
  return post<{ verified: boolean }>("/api/village/vote", kept ? await addKeeper(kept.signer, signed) : signed);
}

/** Comes by, feeds or pets Sprout: once a day each. Gives the town's counts after it. */
export async function careFor(week: number, what: VillageCare) {
  return post<{ today: TownToday }>(
    "/api/village/care",
    await signVillage(await voter(), "care", week, { care: what }, serverNow()),
  );
}
