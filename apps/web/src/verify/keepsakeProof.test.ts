/**
 * P47-9: the proof page's keepsakes on mainnet. X Layer's public RPCs answer an eth_getLogs spanning more than 100
 * blocks with an error, and the row read every Made event from the deploy block to the latest, so it never came. The
 * keepsakes are now read from the contract (made, ownerOf, page) and the transaction is looked for near its own block.
 */
import { describe, expect, it } from "vitest";
import type { Address, Hex, PublicClient } from "viem";
import { LOG_SPAN, readKeepsakeProof } from "./keepsakeProof";

const KEEPSAKES = "0xf0dcafc71bc532caf3953bf9a30ea504d39ed875" as Address;
const RAISER = "0x00000000000000000000000000000000000000aa" as Address;
const TX = `0x${"ab".repeat(32)}` as Hex;
const DEPLOYED = 77_701_503n;
const LATEST = DEPLOYED + 50_000n;
/** one block a second since the deploy; the keepsake was made 20,000 blocks after it */
const MADE_BLOCK = DEPLOYED + 20_000n;
const T0 = 1_796_400_000;
const timeOf = (n: bigint) => T0 + Number(n - DEPLOYED);

function chain(made: Record<number, bigint>) {
  const spans: bigint[] = [];
  const pc = {
    multicall: async ({ contracts }: { contracts: Array<{ functionName: string; args: readonly bigint[] }> }) =>
      contracts.map((c) => {
        if (c.functionName === "made") return made[Number(c.args[1])] ?? 0n;
        if (c.functionName === "ownerOf") return RAISER;
        return { madeAt: timeOf(MADE_BLOCK) };
      }),
    getBlock: async (o?: { blockNumber?: bigint }) => {
      const n = o?.blockNumber ?? LATEST;
      return { number: n, timestamp: BigInt(timeOf(n)) };
    },
    getLogs: async ({ fromBlock, toBlock }: { fromBlock: bigint; toBlock: bigint }) => {
      const span = toBlock - fromBlock + 1n;
      spans.push(span);
      // the public RPCs' own rule
      if (span > LOG_SPAN) throw new Error("block range greater than 100 max");
      return fromBlock <= MADE_BLOCK && MADE_BLOCK <= toBlock ? [{ transactionHash: TX }] : [];
    },
  } as unknown as PublicClient;
  return { pc, spans };
}

const d = { keepsakes: KEEPSAKES, keepsakesBlock: Number(DEPLOYED) } as never;

describe("the proof page's keepsakes (P47-9)", () => {
  it("reads each keepsake from the contract and finds its transaction without one scan over 100 blocks", async () => {
    const { pc, spans } = chain({ 30: 1n });
    const list = await readKeepsakeProof(pc, d, 4n);
    expect(list).toEqual([{ id: 1n, day: 30, raiser: RAISER, madeAt: timeOf(MADE_BLOCK), tx: TX }]);
    expect(spans.length).toBeGreaterThan(0);
    expect(spans.every((s) => s <= LOG_SPAN)).toBe(true);
  });

  it("lists nothing for a pet with no keepsake, and asks for no logs at all", async () => {
    const { pc, spans } = chain({});
    expect(await readKeepsakeProof(pc, d, 9n)).toEqual([]);
    expect(spans).toEqual([]);
  });

  it("is null before the keepsakes are deployed", async () => {
    const { pc } = chain({});
    expect(await readKeepsakeProof(pc, { keepsakes: undefined } as never, 1n)).toBeNull();
  });
});
