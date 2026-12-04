/**
 * The keepsake helpers without a chain: the ABI is the compiled contract's (skipped, never passed empty, where
 * contracts/out is not built), every refusal is named for the screens, a pet's three days are read in the shape the
 * game uses, and a keepsake's id comes from the mined event.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type PublicClient,
  type TransactionReceipt,
  BaseError,
  encodeAbiParameters,
  encodeErrorResult,
  encodeEventTopics,
  getAddress,
} from "viem";
import {
  KEEPSAKE_DAYS,
  RevertedOnChain,
  keepsakeDays,
  keepsakeMadeFrom,
  keepsakeRefusal,
  keepsakesAbi,
  type KeepsakeDeployment,
} from "../src/index";

const KS = getAddress("0x00000000000000000000000000000000000ce5a5");
const d = { keepsakes: KS } as KeepsakeDeployment;

const out = new URL("../../../contracts/out/Keepsakes.sol/Keepsakes.json", import.meta.url);
describe.skipIf(!existsSync(out))("Keepsakes's ABI", () => {
  it("is the compiled contract's, constructor included", () => {
    const compiled = (JSON.parse(readFileSync(out, "utf8")) as { abi: unknown[] }).abi;
    expect(JSON.parse(JSON.stringify(keepsakesAbi))).toEqual(compiled);
  });
});

describe("keepsakeRefusal", () => {
  const wrap = (data: `0x${string}`) => new BaseError("reverted", { cause: Object.assign(new Error("x"), { data }) });
  it("names every refusal the contract declares", () => {
    const want: Record<string, [string, readonly unknown[]]> = {
      TooEarly: ["tooEarly", [1n]],
      NotSaved: ["notSaved", [3]],
      AlreadyMade: ["alreadyMade", []],
      NotPetOwner: ["notPetOwner", []],
      BadDay: ["badDay", []],
      PriceMoved: ["priceMoved", []],
      WrongPayment: ["wrongPayment", []],
      NotTransferable: ["notTransferable", []],
      NothingOwed: ["nothingOwed", []],
      TransferFailed: ["transferFailed", []],
      BadTerms: ["badTerms", []],
    };
    for (const [name, [reason, args]] of Object.entries(want)) {
      const err = keepsakesAbi.find((x) => x.type === "error" && x.name === name);
      expect(err, name).toBeDefined();
      const data = encodeErrorResult({ abi: [err!], errorName: name as never, args: args as never });
      expect(keepsakeRefusal(wrap(data)), name).toBe(reason);
    }
    expect(keepsakeRefusal(new Error("user rejected"))).toBeNull();
  });
});

describe("a pet's three days", () => {
  const pub = {
    multicall: async () => [50000000000000000n, 7n, 50000000000000000n, 0n, 80000000000000000n, 0n],
  } as unknown as PublicClient;
  it("gives when each opens from the pet's birth, its price and its keepsake", async () => {
    const born = 1_794_700_000;
    expect(await keepsakeDays(pub, d, 1n, born)).toEqual([
      { day: 30, readyAt: born + 30 * 86_400, price: 50000000000000000n, made: 7n },
      { day: 100, readyAt: born + 100 * 86_400, price: 50000000000000000n, made: null },
      { day: 365, readyAt: born + 365 * 86_400, price: 80000000000000000n, made: null },
    ]);
  });
  it("is empty before the keepsakes are deployed, and keeps the three days in order", async () => {
    expect(await keepsakeDays(pub, {} as KeepsakeDeployment, 1n, 0)).toEqual([]);
    expect(KEEPSAKE_DAYS).toEqual([30, 100, 365]);
  });
});

describe("a keepsake from the mined event", () => {
  const raiser = getAddress("0x00000000000000000000000000000000000f00d1");
  const made = {
    address: KS,
    topics: encodeEventTopics({ abi: keepsakesAbi, eventName: "Made", args: { keepsake: 4n, petId: 1n, day: 100 } }),
    data: encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [raiser, 50000000000000000n]),
  };
  const receipt = (status: "success" | "reverted", logs: unknown[]) =>
    ({ status, logs, transactionHash: "0x01" }) as unknown as TransactionReceipt;
  it("reads the keepsake's id", () => {
    expect(keepsakeMadeFrom(receipt("success", [made]), KS)).toBe(4n);
  });
  it("ignores another contract's events, and calls a turned-down transaction what it is", () => {
    expect(() => keepsakeMadeFrom(receipt("success", [{ ...made, address: raiser }]), KS)).toThrow(/no keepsake/);
    expect(() => keepsakeMadeFrom(receipt("reverted", [made]), KS)).toThrow(RevertedOnChain);
  });
});
