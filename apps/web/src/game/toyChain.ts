/**
 * Row T, the circuit toy (BUILD-STATUS 398): which brain on X Layer the toy may honestly compare a pet with, and the one
 * read that asks it.
 *
 * - A pet kept on X Layer whose saved brain is its brain now: PetRegistry.replayStep (the same call the proof page and a
 *   spar's check use), at one block.
 * - A pet kept on X Layer that has learned since: the saved brain is older, so nothing is compared (the toy says so).
 * - A pet not kept, still on its plain starter brain, and the landing's pet: the starter circuit, through the
 *   processor's step, state and inputs packed as PetRegistry._packBits packs them.
 * - Any other brain lives only in this browser: nothing is compared.
 */
import type { Growth, Pet } from "@lingxi/game";
import { ruleSkillIds } from "@lingxi/game";
import type { Hex } from "viem";
import { packBits, unpackBits, type Beat } from "../play/toy";
import { mindKey } from "./chainRecords";

export type ToyTarget =
  | { kind: "starter"; line: Pet["line"]; circuitId: bigint }
  /** any taped-out brain read through the processor's step, named for the reader (the village pet's week, row V) */
  | { kind: "circuit"; circuitId: bigint; name: { en: string; zh: string } }
  | { kind: "pet"; petId: bigint }
  | { kind: "stale"; petId: bigint }
  | { kind: "browser-only" };

/** The parts of a pet that decide which circuit its brain is. */
export type MindOf = Pick<Pet, "line" | "lessons" | "instincts" | "family" | "outside"> & { growth?: Growth };

/** The parts of a chain record the toy reads. */
export interface RecordOf {
  petId: string;
  brainKey?: string;
}

export function chainTarget(pet: MindOf, record: RecordOf | null, circuits: Record<string, { id: string }>): ToyTarget {
  const skills = ruleSkillIds(pet.growth);
  if (record) {
    const petId = BigInt(record.petId);
    const now = mindKey(pet.lessons, pet.instincts ?? 0, pet.outside, skills);
    // a record without a key runs the brain it hatched with (ChainCheck reads it the same way)
    return record.brainKey !== undefined && record.brainKey !== now ? { kind: "stale", petId } : { kind: "pet", petId };
  }
  const plain = !pet.family && !pet.outside && !(pet.instincts ?? 0) && pet.lessons.length === 0 && skills.length === 0;
  const circuit = circuits[pet.line];
  return plain && circuit
    ? { kind: "starter", line: pet.line, circuitId: BigInt(circuit.id) }
    : { kind: "browser-only" };
}

/** One read of a contract at a block; the caller binds the address and ABI (processor for step, registry otherwise). */
export type ChainRead = (q: {
  functionName: string;
  args: readonly unknown[];
  blockNumber: bigint;
}) => Promise<unknown>;

export interface Situation {
  /** the pet's memory bits, bit 0 first */
  stateBits: readonly number[];
  /** the 16 input pins as one number (encodeSenses) */
  word: number;
}

/** Asks X Layer what the target brain answers in this situation: its output byte, next memory, and the block read at. */
export async function askChain(
  target: ToyTarget,
  s: Situation,
  io: { read: ChainRead; block: () => Promise<bigint> },
): Promise<Beat & { block: bigint }> {
  if (target.kind === "stale" || target.kind === "browser-only") throw new Error("this brain is not on X Layer");
  const state = s.stateBits.reduce((v, b, i) => v + (b ? 2 ** i : 0), 0);
  const block = await io.block();
  if (target.kind === "starter" || target.kind === "circuit") {
    const [next, out] = (await io.read({
      functionName: "step",
      args: [target.circuitId, packBits(state, s.stateBits.length), packBits(s.word, 16)],
      blockNumber: block,
    })) as readonly [Hex, Hex];
    return { out: unpackBits(out), state: unpackBits(next), block };
  }
  const [next, out] = (await io.read({
    functionName: "replayStep",
    args: [target.petId, BigInt(state), s.word],
    blockNumber: block,
  })) as readonly [bigint, number];
  return { out: Number(out), state: Number(next), block };
}
