/**
 * Which of this device's pets are founders (plan 47 A3), as a small store the drawing code can read without pulling in
 * any chain code (P3). Its only writer is chainRecords.ts: each pet's number comes from its chain record, which holds
 * what FounderEggs.numberOf said after the pet's hatch or crown and on every load since (founders.ts refreshes it).
 * Other players' pets never come through here: their numbers are the server's vouched field.
 */
import { create } from "zustand";

/** A pet hatched from a founder egg on the egg screen, being kept on X Layer from it (afterHatch.ts). */
export interface FounderTask {
  egg: number;
  name: string;
  /** "pending": the hatch was sent and X Layer has not confirmed it yet; the chain store keeps watching (P47-11) */
  state: "working" | "pending" | "done" | "failed";
  /** why it did not finish, as founders.ts names it */
  problem?: string;
}

interface Marks {
  /** founder number by pet key (the pet's birth time); a pet that is not a founder is absent */
  byPet: Record<string, number>;
  /** the lowest unused egg the wallet checked on the egg screen holds, as last read from X Layer (founders.ts) */
  walletEgg: number | null;
  task: FounderTask | null;
}

export const useFounderMarks = create<Marks>(() => ({ byPet: {}, walletEgg: null, task: null }));

/** Sets every pet's mark from the chain records on this device (keyed by pet key). */
export function marksFromRecords(records: Record<string, { founder?: number }>): void {
  const byPet: Record<string, number> = {};
  for (const [k, r] of Object.entries(records)) if (r.founder && r.founder > 0) byPet[k] = r.founder;
  const was = useFounderMarks.getState().byPet;
  const same =
    Object.keys(was).length === Object.keys(byPet).length && Object.entries(byPet).every(([k, n]) => was[k] === n);
  if (!same) useFounderMarks.setState({ byPet });
}

/** This device's pet's founder number, or 0; follows the chain record as it changes. */
export function useOwnFounder(pet: { bornAt: number } | null | undefined): number {
  return useFounderMarks((s) => (pet ? (s.byPet[String(pet.bornAt)] ?? 0) : 0));
}
