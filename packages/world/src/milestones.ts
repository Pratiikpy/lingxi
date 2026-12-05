/**
 * A pet's growing-up days (plan 47 A5), kept as a baby's first year is kept in Chinese families: 满月 at 30 days, 百日
 * at 100 and 周岁 at 365. The free part is for every pet, on its own age on the device: a party at home that plays once,
 * a letter, and on 满月 red eggs in the bag. (The keepsake made on X Layer is the game's, apps/web keepsakes.ts.)
 */

/** The red eggs (红鸡蛋) handed round at a pet's 满月. */
export const RED_EGG_ITEM = 7301;

export interface Milestone {
  day: 30 | 100 | 365;
  name: { en: string; zh: string };
  /** what its free party leaves in the bag */
  gift?: { item: number; n: number };
  /** built later (the 抓周 scene for 周岁 is made before November 2027): listed, never played yet */
  later?: true;
}

export const MILESTONES: readonly Milestone[] = [
  { day: 30, name: { en: "Full month", zh: "满月" }, gift: { item: RED_EGG_ITEM, n: 2 } },
  { day: 100, name: { en: "Hundred days", zh: "百日" } },
  { day: 365, name: { en: "First birthday", zh: "周岁" }, later: true },
];

const DAY_MS = 86_400_000;

/** How many whole days a pet born at `bornAt` has lived at `now` (both in ms): 0 on its first day. */
export const daysLived = (bornAt: number, now: number): number => Math.max(0, Math.floor((now - bornAt) / DAY_MS));

/** When a pet born at `bornAt` reaches `day` (ms). */
export const milestoneAt = (bornAt: number, day: number): number => bornAt + day * DAY_MS;

/** The flag a world keeps once a pet's party for `day` has played (WorldState.flags: lower case, at most 32). */
export const partyFlag = (bornAt: number, day: number): string => `party-${day}-${Math.max(0, bornAt).toString(36)}`;

/**
 * The parties due for a pet now, oldest first: every day it has reached whose party has not played. Only the last is
 * played as a party; the ones before it (a pet that was already older when this arrived) are kept quietly, gifts and
 * letters still given.
 */
export function partiesDue(bornAt: number, now: number, flags: readonly string[]): Milestone[] {
  const lived = daysLived(bornAt, now);
  return MILESTONES.filter((m) => !m.later && lived >= m.day && !flags.includes(partyFlag(bornAt, m.day)));
}
