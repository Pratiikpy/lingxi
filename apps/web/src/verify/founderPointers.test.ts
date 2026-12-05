/**
 * P47-9 for founders: the proof page's two founder transactions come from the server's index as pointers, and each is
 * accepted only when its receipt, read from X Layer, holds FounderEggs' own event for this egg and this pet. No log scan
 * is made (X Layer's public RPCs refuse one over 100 blocks).
 */
import { describe, expect, it, vi } from "vitest";
import { type Address, type Hex, type PublicClient, encodeAbiParameters, encodeEventTopics, parseAbiItem } from "viem";

vi.mock("@lingxi/chain", async (orig) => ({
  ...(await orig<object>()),
  founderNumbers: async () => ({ "4": 1 }),
  readFounderSale: async () => ({ supply: 419 }),
}));
const { readFounderProof } = await import("./founderProof");

const EGGS = "0x29d608470c8893da8b1982757a5110604f556116" as Address;
const OWNER = "0x00000000000000000000000000000000000000aa" as Address;
const USED = `0x${"11".repeat(32)}` as Hex;
const BOUGHT_TX = `0x${"22".repeat(32)}` as Hex;
const FOUNDED = parseAbiItem(
  "event Founded(uint256 indexed eggId, uint256 indexed petId, address indexed owner, bool hatched)",
);
const BOUGHT = parseAbiItem(
  "event Bought(address indexed buyer, uint256 firstEgg, uint256 quantity, uint256 paid, uint8 way)",
);

const founded = (egg: bigint, pet: bigint) => ({
  address: EGGS,
  topics: encodeEventTopics({ abi: [FOUNDED], eventName: "Founded", args: { eggId: egg, petId: pet, owner: OWNER } }),
  data: encodeAbiParameters([{ type: "bool" }], [true]),
});
const bought = (first: bigint, q: bigint) => ({
  address: EGGS,
  topics: encodeEventTopics({ abi: [BOUGHT], eventName: "Bought", args: { buyer: OWNER } }),
  data: encodeAbiParameters(
    [{ type: "uint256" }, { type: "uint256" }, { type: "uint256" }, { type: "uint8" }],
    [first, q, q * 10n ** 17n, 0],
  ),
});

function chain(receipts: Record<string, unknown[]>) {
  const getLogs = vi.fn();
  const pc = {
    getLogs,
    getTransactionReceipt: async ({ hash }: { hash: Hex }) => {
      const logs = receipts[hash];
      if (!logs) throw new Error("not found");
      return { status: "success", logs };
    },
  } as unknown as PublicClient;
  return { pc, getLogs };
}
const d = { founderEggs: EGGS, founderEggsBlock: 1 } as never;

describe("a founder's transactions on the proof page (P47-9)", () => {
  it("accepts the server's pointers when the receipts on X Layer hold this egg's events, and scans no logs", async () => {
    const { pc, getLogs } = chain({ [USED]: [founded(1n, 4n)], [BOUGHT_TX]: [bought(1n, 2n)] });
    const p = await readFounderProof(pc, d, 4n, async () => ({ usedTx: USED, eggTx: BOUGHT_TX }));
    expect(p).toMatchObject({ number: 1, usedTx: USED, eggTx: BOUGHT_TX, hatched: true });
    expect(getLogs).not.toHaveBeenCalled();
  });

  it("refuses a pointer whose receipt is for another egg or another pet", async () => {
    const { pc } = chain({ [USED]: [founded(2n, 4n)], [BOUGHT_TX]: [bought(5n, 2n)] });
    const p = await readFounderProof(pc, d, 4n, async () => ({ usedTx: USED, eggTx: BOUGHT_TX }));
    expect(p).toMatchObject({ number: 1, usedTx: null, eggTx: null, hatched: null });
  });

  it("says not found when there is no pointer or the receipt cannot be read", async () => {
    const { pc } = chain({});
    expect(await readFounderProof(pc, d, 4n, async () => null)).toMatchObject({ usedTx: null, eggTx: null });
    expect(await readFounderProof(pc, d, 4n, async () => ({ usedTx: USED, eggTx: BOUGHT_TX }))).toMatchObject({
      usedTx: null,
      eggTx: null,
    });
  });
});
