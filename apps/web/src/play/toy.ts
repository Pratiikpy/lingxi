/**
 * Row T, the circuit toy (BUILD-STATUS 398): its logic, kept apart from the screen so it is tested on its own.
 *
 * Six switches a person can flip become the pet's sixteen senses (LX-PET/1); the situation is packed for X Layer the
 * way PetRegistry._packBits packs it (little-endian: bit 0 of the value is bit 0 of the first byte); and the mark
 * beside the answer says what X Layer said, or that it did not answer, never more than that.
 */
import { type Senses, timeOfDay } from "@lingxi/brain";
import type { Expression } from "@lingxi/art";
import type { Hex } from "viem";

export type SwitchId = "hungry" | "tired" | "dirty" | "friend" | "scary" | "here";

export interface ToySwitch {
  id: SwitchId;
  /** the sense it moves, and the value it moves it to while on */
  field: keyof Senses;
  on: number;
  en: string;
  zh: string;
}

/** What a pet senses with every switch off: full, happy, fine, tidy, alone, nothing happening. */
const CALM = { hunger: 0, joy: 2, energy: 2, clean: 2, action: 0, event: 0, owner: 0 } as const;

export const SWITCHES: readonly ToySwitch[] = [
  // N4: the levels a hatched pet's own rules answer ("starving then eat", "exhausted then sleep"), named as its rule
  // chips name them; merely hungry or tired, a new pet carries on, which read as the switch doing nothing
  { id: "hungry", field: "hunger", on: 3, en: "Starving", zh: "饿坏了" },
  { id: "tired", field: "energy", on: 0, en: "Exhausted", zh: "累瘫了" },
  { id: "dirty", field: "clean", on: 0, en: "Dirty", zh: "脏了" },
  { id: "friend", field: "event", on: 1, en: "A friend near", zh: "朋友在旁边" },
  { id: "scary", field: "event", on: 3, en: "Something scary", zh: "有可怕的东西" },
  { id: "here", field: "owner", on: 1, en: "You are here", zh: "你在身边" },
];

/** The senses for the switches that are on, at a local hour (the time of day follows the person's own clock). */
export function toySenses(on: ReadonlySet<SwitchId>, hour: number): Senses {
  const s: Senses = { ...CALM, time: timeOfDay(hour) };
  for (const sw of SWITCHES) if (on.has(sw.id)) s[sw.field] = sw.on;
  return s;
}

/** The switches after one is flipped: a friend near and something scary share one sense, so one turns the other off. */
export function toggled(on: ReadonlySet<SwitchId>, id: SwitchId): Set<SwitchId> {
  const next = new Set(on);
  if (next.has(id)) {
    next.delete(id);
    return next;
  }
  const field = SWITCHES.find((s) => s.id === id)?.field;
  for (const sw of SWITCHES) if (sw.field === field) next.delete(sw.id);
  next.add(id);
  return next;
}

/** A value as the processor reads it: `bits` bits, little-endian, in whole bytes (PetRegistry._packBits). */
export function packBits(value: number, bits: number): Hex {
  if (!Number.isInteger(value) || value < 0 || (bits < 31 && value >= 2 ** bits))
    throw new Error(`${value} does not fit in ${bits} bits`);
  let hex = "0x";
  for (let i = 0; i < Math.ceil(bits / 8); i++)
    hex += (Math.floor(value / 2 ** (8 * i)) % 256).toString(16).padStart(2, "0");
  return hex as Hex;
}

/** The number a little-endian byte string carries (a state the processor answered). */
export function unpackBits(hex: Hex): number {
  const body = hex.slice(2);
  let v = 0;
  for (let i = body.length / 2 - 1; i >= 0; i--) v = v * 256 + parseInt(body.slice(2 * i, 2 * i + 2), 16);
  return v;
}

/** One beat's result as both sides give it: the output byte and the next memory, as a number. */
export interface Beat {
  out: number;
  state: number;
}

export type ChainAsk =
  | { phase: "asking"; since: number; now: number }
  | { phase: "answered"; local: Beat; chain: Beat; block: bigint; viaServer: boolean }
  | { phase: "down" }
  | { phase: "offline" };

export type MarkKind = "asking" | "slow" | "agrees" | "agrees-via-server" | "differs" | "down" | "offline";

/** How long X Layer may take before the toy says it is slow (it keeps asking). */
export const SLOW_MS = 6_000;

/** What the mark beside the answer says. */
export function chainMark(a: ChainAsk): { kind: MarkKind } {
  switch (a.phase) {
    case "asking":
      return { kind: a.now - a.since >= SLOW_MS ? "slow" : "asking" };
    case "answered": {
      const same = a.chain.out === a.local.out && a.chain.state === a.local.state;
      if (!same) return { kind: "differs" };
      return { kind: a.viaServer ? "agrees-via-server" : "agrees" };
    }
    case "down":
      return { kind: "down" };
    case "offline":
      return { kind: "offline" };
  }
}

/** The pet's face for an answer, by the room's own rules (scene/petLife.ts): what it wants first, then its mood. */
export function faceFor(want: number, mood: number): Expression {
  if (want === 5) return "sulk";
  if (want === 3) return "sleepy";
  if (want === 1) return "sad";
  if (want === 6) return "shy";
  if (mood === 3) return "sparkly";
  if (mood === 2) return "happy";
  if (mood === 0) return "sulk";
  return "neutral";
}
