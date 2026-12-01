/**
 * Row T (BUILD-STATUS 398): which brain on X Layer the circuit toy may honestly compare with, and how it asks.
 * A kept pet whose saved brain is its brain now is asked through PetRegistry.replayStep; a pet still on its plain
 * starter brain (and the landing's pet) is asked as that starter circuit on the processor; any other brain lives only
 * in the browser, and the toy says so rather than compare it with a different circuit.
 */
import { describe, expect, it } from "vitest";
import { STARTERS } from "@lingxi/brain";
import { type ToyTarget, askChain, chainTarget } from "./toyChain";

const plain = {
  line: "gentle" as const,
  lessons: [],
  instincts: 0,
  growth: undefined,
  family: undefined,
  outside: undefined,
};
/** a real lesson: the first rule of another egg's brain */
const lesson = STARTERS.bold.rules[0]!;
const circuits = { gentle: { id: "1" }, bold: { id: "2" }, curious: { id: "3" } };

describe("which brain on X Layer the toy compares with", () => {
  it("a pet on its plain starter brain, not kept: the starter circuit", () => {
    expect(chainTarget(plain, null, circuits)).toEqual({ kind: "starter", line: "gentle", circuitId: 1n });
  });

  it("a pet that has learned, not kept: only in the browser", () => {
    expect(chainTarget({ ...plain, lessons: [lesson] }, null, circuits)).toEqual({
      kind: "browser-only",
    });
    expect(chainTarget({ ...plain, instincts: 2 }, null, circuits)).toEqual({ kind: "browser-only" });
  });

  it("a kept pet whose saved brain is its brain now: the pet itself, through the registry", () => {
    const rec = { petId: "7", brainKey: "[]" };
    expect(chainTarget(plain, rec, circuits)).toEqual({ kind: "pet", petId: 7n });
  });

  it("a kept pet that has learned since its brain was saved: says the saved brain is older", () => {
    const rec = { petId: "7", brainKey: "[]" };
    const learned = { ...plain, lessons: [lesson] };
    expect(chainTarget(learned, rec, circuits)).toEqual({ kind: "stale", petId: 7n });
  });

  it("a kept pet with no recorded brain key runs the brain it hatched with: the pet itself", () => {
    expect(chainTarget(plain, { petId: "3" }, circuits)).toEqual({ kind: "pet", petId: 3n });
  });
});

describe("asking X Layer", () => {
  const block = 77_000_123n;

  it("a starter circuit: the processor's step, packed little-endian, read at one block", async () => {
    const calls: unknown[] = [];
    const read = async (q: { functionName: string; args: readonly unknown[]; blockNumber: bigint }) => {
      calls.push(q);
      return ["0x05", "0x12"] as const;
    };
    const t: ToyTarget = { kind: "starter", line: "gentle", circuitId: 1n };
    const a = await askChain(
      t,
      { stateBits: [1, 0, 1, 0, 0, 0, 0, 0], word: 0x1234 },
      { read, block: async () => block },
    );
    expect(a).toEqual({ out: 0x12, state: 5, block });
    expect(calls).toEqual([{ functionName: "step", args: [1n, "0x05", "0x3412"], blockNumber: block }]);
  });

  it("any named circuit (the village pet's week): the processor's step on that circuit", async () => {
    const calls: unknown[] = [];
    const read = async (q: { functionName: string; args: readonly unknown[]; blockNumber: bigint }) => {
      calls.push(q);
      return ["0x00", "0x07"] as const;
    };
    const t: ToyTarget = { kind: "circuit", circuitId: 512n, name: { en: "the village pet", zh: "村宠" } };
    const a = await askChain(t, { stateBits: [0, 0], word: 0x0001 }, { read, block: async () => block });
    expect(a).toEqual({ out: 7, state: 0, block });
    expect(calls).toEqual([{ functionName: "step", args: [512n, "0x00", "0x0100"], blockNumber: block }]);
  });

  it("a kept pet: the registry's replayStep with the memory as one number", async () => {
    const calls: unknown[] = [];
    const read = async (q: { functionName: string; args: readonly unknown[]; blockNumber: bigint }) => {
      calls.push(q);
      return [6n, 0x21] as const;
    };
    const a = await askChain(
      { kind: "pet", petId: 7n },
      { stateBits: [0, 1, 1, 0, 0, 0, 0, 0, 1], word: 0xffff },
      { read, block: async () => block },
    );
    expect(a).toEqual({ out: 0x21, state: 6, block });
    expect(calls).toEqual([{ functionName: "replayStep", args: [7n, 0x106n, 0xffff], blockNumber: block }]);
  });

  it("refuses to ask about a brain that is not on X Layer", async () => {
    const read = async () => {
      throw new Error("must not be asked");
    };
    await expect(
      askChain({ kind: "browser-only" }, { stateBits: [], word: 0 }, { read, block: async () => block }),
    ).rejects.toThrow(/not on X Layer/);
  });
});
