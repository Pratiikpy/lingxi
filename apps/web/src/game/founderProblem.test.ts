/** Plan 47 A3: what a founder screen says went wrong, read from the contract's own refusal or from the wallet. */
import { describe, expect, it } from "vitest";
import { encodeErrorResult } from "viem";
import { founderEggsAbi } from "@lingxi/chain";
import { founderProblem } from "./founderProblem";

describe("founderProblem", () => {
  it("decodes the contract's refusals by name or by selector", () => {
    expect(founderProblem(new Error('The contract function "buy" reverted with the following reason: SoldOut()'))).toBe(
      "soldOut",
    );
    const data = encodeErrorResult({ abi: founderEggsAbi, errorName: "AlreadyFounder", args: [3n] });
    expect(founderProblem(new Error(`execution reverted: ${data}`))).toBe("alreadyFounder");
    expect(founderProblem(new Error("WalletFull()"))).toBe("walletFull");
    expect(founderProblem(new Error("NotEggOwner()"))).toBe("notEggOwner");
  });
  it("names the wallet's own refusals", () => {
    expect(founderProblem(new Error("noWallet"))).toBe("noWallet");
    expect(founderProblem("User rejected the request.")).toBe("rejected");
    expect(founderProblem(new Error("notEnoughOkb"))).toBe("notEnoughOkb");
    expect(founderProblem(new Error("insufficient funds for gas * price + value"))).toBe("notEnoughOkb");
    expect(founderProblem(new Error("The current chain of the wallet (id: 1) does not match the target chain"))).toBe(
      "wrongNetwork",
    );
    expect(founderProblem(new Error("deviceKept"))).toBe("deviceKept");
    expect(founderProblem(undefined)).toBe("failed");
  });
});
