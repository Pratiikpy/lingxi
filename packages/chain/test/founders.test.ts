/**
 * The founder-egg helpers without a chain: the ABIs are the compiled contracts' (skipped, never passed empty, where
 * contracts/out is not built), every refusal the contract can give is named for the screens, the sale and the numbers
 * are read in the shapes the game uses, and egg and pet ids come from the mined events, never from a simulation.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type Address,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
  BaseError,
  encodeAbiParameters,
  encodeErrorResult,
  encodeEventTopics,
  toFunctionSelector,
} from "viem";
import {
  FOUNDER_PHASES,
  RevertedOnChain,
  eggsBoughtFrom,
  founderEggsAbi,
  founderFrom,
  founderLookAbi,
  founderNumbers,
  founderRefusal,
  readFounderSale,
  type FounderDeployment,
} from "../src/index";

const EGGS: Address = "0x00000000000000000000000000000000000E6650";
const d = { founderEggs: EGGS } as FounderDeployment;

for (const [name, abi] of [
  ["FounderEggs", founderEggsAbi],
  ["FounderLook", founderLookAbi],
] as const) {
  const out = new URL(`../../../contracts/out/${name}.sol/${name}.json`, import.meta.url);
  describe.skipIf(!existsSync(out))(`${name}'s ABI`, () => {
    it("is the compiled contract's, constructor included", () => {
      const compiled = (JSON.parse(readFileSync(out, "utf8")) as { abi: unknown[] }).abi;
      expect(JSON.parse(JSON.stringify(abi))).toEqual(compiled);
    });
  });
}

describe("founderRefusal", () => {
  const errors = founderEggsAbi.filter((x) => x.type === "error");

  it("names every refusal the contract declares, from viem's decoded error and from bare revert data", () => {
    const expected: Record<string, string> = {
      NotOpen: "notOpen",
      SoldOut: "soldOut",
      WalletFull: "walletFull",
      PriceMoved: "priceMoved",
      WrongPayment: "wrongPayment",
      NotHolder: "notHolder",
      TokenTied: "tokenTied",
      UnknownCollection: "unknownCollection",
      NotEggOwner: "notEggOwner",
      NotPetOwner: "notPetOwner",
      AlreadyFounder: "alreadyFounder",
      ReserveSpent: "reserveSpent",
      SaleClosed: "saleClosed",
      NothingOwed: "nothingOwed",
      TransferFailed: "transferFailed",
      BadTerms: "badTerms",
    };
    for (const e of errors) {
      if (e.name === "BadSetup" || e.name.startsWith("ERC721") || e.name.startsWith("Ownable")) continue;
      if (e.name === "ReentrancyGuardReentrantCall") continue;
      expect(expected[e.name], `a screen reason for ${e.name}`).toBeDefined();
      const args = e.inputs.map((i) => (i.type === "address" ? EGGS : 7n));
      const data = encodeErrorResult({ abi: founderEggsAbi, errorName: e.name, args } as never);
      // a wallet that passes back only the revert data
      expect(founderRefusal(new BaseError("execution reverted", { details: data }))).toBe(expected[e.name]);
      // a message carrying the name
      expect(founderRefusal(new Error(`The contract function reverted with: ${e.name}()`))).toBe(expected[e.name]);
    }
  });

  it("names the registry's starter-brain refusal a hatch can meet, and nothing else", () => {
    expect(founderRefusal(new Error(`reverted ${toFunctionSelector("NotStarter()")}`))).toBe("notStarter");
    expect(founderRefusal(new Error("user rejected the request"))).toBeNull();
    expect(founderRefusal(null)).toBeNull();
  });
});

/** A client that answers the reads the helpers make, and refuses any other. */
function stubClient(answers: Record<string, unknown>): PublicClient {
  return {
    readContract: async ({ functionName }: { functionName: string }) => {
      if (!(functionName in answers)) throw new Error(`unexpected read ${functionName}`);
      return answers[functionName];
    },
  } as unknown as PublicClient;
}

describe("reading the sale", () => {
  const state = (phase: number) => ({
    price: 10n ** 17n,
    supply: 419n,
    reserve: 19n,
    perWallet: 2n,
    sold: 5n,
    gifted: 2n,
    used: 3n,
    left: 395n,
    opens: 1_800_000_000n,
    holderEnds: 1_800_086_400n,
    closes: 1_801_209_600n,
    phase,
  });

  it("gives the terms, counts and phase as numbers the screens use", async () => {
    for (const [i, phase] of FOUNDER_PHASES.entries()) {
      const s = await readFounderSale(stubClient({ saleState: state(i) }), d);
      expect(s).toEqual({
        price: 10n ** 17n,
        supply: 419,
        reserve: 19,
        perWallet: 2,
        sold: 5,
        gifted: 2,
        used: 3,
        left: 395,
        opens: 1_800_000_000,
        holderEnds: 1_800_086_400,
        closes: 1_801_209_600,
        phase,
      });
    }
  });

  it("is null before the eggs are deployed, and refuses a phase it does not know", async () => {
    expect(await readFounderSale(stubClient({}), {} as FounderDeployment)).toBeNull();
    await expect(readFounderSale(stubClient({ saleState: state(4) }), d)).rejects.toThrow("unknown sale phase 4");
  });

  it("reads many pets' numbers in one call, keyed by pet id", async () => {
    const pub = stubClient({ numbersOf: [0n, 12n, 419n] });
    expect(await founderNumbers(pub, d, [1n, 2n, 3n])).toEqual({ "1": 0, "2": 12, "3": 419 });
    expect(await founderNumbers(pub, d, [])).toEqual({});
    expect(await founderNumbers(pub, {} as FounderDeployment, [1n])).toEqual({});
  });
});

describe("ids from mined events", () => {
  const log = (eventName: "Bought" | "Gifted" | "Founded", args: Record<string, unknown>, data: Hex) => ({
    address: EGGS.toLowerCase() as Address,
    topics: encodeEventTopics({ abi: founderEggsAbi, eventName, args } as never) as [Hex, ...Hex[]],
    data,
  });
  const receipt = (logs: unknown[], status: "success" | "reverted" = "success") =>
    ({ status, logs, transactionHash: "0xabc" }) as unknown as TransactionReceipt;
  const transfer = {
    address: EGGS,
    topics: encodeEventTopics({
      abi: founderEggsAbi,
      eventName: "Transfer",
      args: { from: "0x0000000000000000000000000000000000000000", to: EGGS, tokenId: 3n },
    }) as [Hex, ...Hex[]],
    data: "0x" as Hex,
  };

  it("reads the egg numbers a purchase or a gift made", () => {
    const bought = log(
      "Bought",
      { buyer: EGGS },
      encodeAbiParameters(
        [{ type: "uint256" }, { type: "uint256" }, { type: "uint256" }, { type: "uint8" }],
        [3n, 2n, 2n * 10n ** 17n, 0],
      ),
    );
    expect(eggsBoughtFrom(receipt([transfer, bought]), EGGS)).toEqual([3n, 4n]);
    const gifted = log(
      "Gifted",
      { to: EGGS },
      encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }], [20n, 1n]),
    );
    expect(eggsBoughtFrom(receipt([gifted]), EGGS)).toEqual([20n]);
  });

  it("reads the pet a hatch or crown numbered", () => {
    const founded = log(
      "Founded",
      { eggId: 7n, petId: 42n, owner: EGGS },
      encodeAbiParameters([{ type: "bool" }], [true]),
    );
    expect(founderFrom(receipt([transfer, founded]), EGGS)).toEqual({ eggId: 7n, petId: 42n });
  });

  it("ignores another contract's events, and calls a turned-down transaction what it is", () => {
    const founded = {
      ...log("Founded", { eggId: 7n, petId: 42n, owner: EGGS }, encodeAbiParameters([{ type: "bool" }], [true])),
      address: "0x0000000000000000000000000000000000000001" as Address,
    };
    expect(() => founderFrom(receipt([founded]), EGGS)).toThrow("no founder made");
    expect(() => eggsBoughtFrom(receipt([]), EGGS)).toThrow("no eggs bought");
    expect(() => founderFrom(receipt([], "reverted"), EGGS)).toThrow(RevertedOnChain);
    expect(() => eggsBoughtFrom(receipt([], "reverted"), EGGS)).toThrow(RevertedOnChain);
  });
});
