/**
 * The season-pass helpers without a chain: the ABI is the compiled contract's (skipped, never passed empty, where
 * contracts/out is not built), every refusal the contract or the market can give is named for the screens, editions
 * and passes are read in the shapes the game uses, and a purchase is read from the mined event.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type Address,
  type PublicClient,
  type TransactionReceipt,
  BaseError,
  encodeAbiParameters,
  encodeErrorResult,
  encodeEventTopics,
  getAddress,
} from "viem";
import {
  PASS_SEASONS,
  RevertedOnChain,
  passBoughtFrom,
  passRefusal,
  passesHeld,
  readEditions,
  seasonPassAbi,
  type PassDeployment,
} from "../src/index";

const PASS: Address = getAddress("0x0000000000000000000000000000000000005ea5");
const d = { seasonPass: PASS } as PassDeployment;

const out = new URL("../../../contracts/out/SeasonPass.sol/SeasonPass.json", import.meta.url);
describe.skipIf(!existsSync(out))("SeasonPass's ABI", () => {
  it("is the compiled contract's, constructor included", () => {
    const compiled = (JSON.parse(readFileSync(out, "utf8")) as { abi: unknown[] }).abi;
    expect(JSON.parse(JSON.stringify(seasonPassAbi))).toEqual(compiled);
  });
});

describe("passRefusal", () => {
  const wrap = (data: `0x${string}`) => new BaseError("reverted", { cause: Object.assign(new Error("x"), { data }) });
  it("names every refusal the contract declares", () => {
    const names = seasonPassAbi.filter((x) => x.type === "error").map((x) => x.name);
    const want: Record<string, string> = {
      NotInSeason: "notInSeason",
      AlreadyOwned: "alreadyOwned",
      PriceMoved: "priceMoved",
      WrongPayment: "wrongPayment",
      NoEdition: "noEdition",
      BadTerms: "badTerms",
      NothingOwed: "nothingOwed",
      TransferFailed: "transferFailed",
    };
    for (const n of names) {
      if (!(n in want)) continue;
      const err = seasonPassAbi.find((x) => x.type === "error" && x.name === n)!;
      const args =
        n === "NotInSeason"
          ? ([1, 0] as const)
          : n === "SeasonTaken" || n === "NotAnItem"
            ? ([1n] as const)
            : ([] as const);
      const data = encodeErrorResult({ abi: [err], errorName: n, args: args as never });
      expect(passRefusal(wrap(data)), n).toBe(want[n]);
    }
  });
  it("calls the market running out of copies or grant 'sold out', and knows nothing else", () => {
    for (const n of ["SoldOut", "NotMinter", "OverCap"]) {
      const data = encodeErrorResult({ abi: [{ type: "error", name: n, inputs: [] }], errorName: n });
      expect(passRefusal(wrap(data)), n).toBe("soldOut");
    }
    expect(passRefusal(new Error("user rejected"))).toBeNull();
  });
});

describe("reading editions and passes", () => {
  const edition = (season: number, price: bigint, sold: number, first: number) => ({
    season,
    price,
    sold,
    items: [0, 1, 2, 3, 4].map((i) => BigInt(first + i)),
  });
  const pub = {
    readContract: async ({ functionName }: { functionName: string }) => {
      if (functionName === "editions") return 2n;
      if (functionName === "passesOf") return [false, true];
      throw new Error(functionName);
    },
    multicall: async () => [edition(0, 10n ** 17n, 3, 10), edition(1, 10n ** 17n, 0, 20)],
  } as unknown as PublicClient;

  it("reads every edition with its season name and five item ids", async () => {
    expect(await readEditions(pub, d)).toEqual([
      { id: 1, season: "blossom", price: 10n ** 17n, sold: 3, items: [10, 11, 12, 13, 14] },
      { id: 2, season: "lantern", price: 10n ** 17n, sold: 0, items: [20, 21, 22, 23, 24] },
    ]);
  });
  it("names the seasons a wallet holds", async () => {
    expect(await passesHeld(pub, d, PASS)).toEqual(["lantern"]);
  });
  it("is empty before the pass is deployed", async () => {
    expect(await readEditions(pub, {} as PassDeployment)).toEqual([]);
    expect(await passesHeld(pub, {} as PassDeployment, PASS)).toEqual([]);
  });
  it("keeps the world's order of seasons", () => {
    expect(PASS_SEASONS).toEqual(["blossom", "lantern", "harvest", "frost"]);
  });
});

describe("a purchase from the mined event", () => {
  const to: Address = getAddress("0x00000000000000000000000000000000000f00d1");
  const bought = {
    address: PASS,
    topics: encodeEventTopics({ abi: seasonPassAbi, eventName: "Bought", args: { buyer: to, to, edition: 2n } }),
    data: encodeAbiParameters([{ type: "uint256" }], [10n ** 17n]),
  };
  const receipt = (status: "success" | "reverted", logs: unknown[]) =>
    ({ status, logs, transactionHash: "0x01" }) as unknown as TransactionReceipt;

  it("reads the edition and who holds it", () => {
    expect(passBoughtFrom(receipt("success", [bought]), PASS)).toEqual({ edition: 2, to });
  });
  it("ignores another contract's events, and calls a turned-down transaction what it is", () => {
    expect(() => passBoughtFrom(receipt("success", [{ ...bought, address: to }]), PASS)).toThrow(/no pass/);
    expect(() => passBoughtFrom(receipt("reverted", [bought]), PASS)).toThrow(RevertedOnChain);
  });
});
