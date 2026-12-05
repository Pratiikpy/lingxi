/** Plan 47 A4, A5: what a season-pass or keepsake screen says went wrong, from the contract's refusal or the wallet. */
import { describe, expect, it } from "vitest";
import { encodeErrorResult } from "viem";
import { keepsakesAbi } from "@lingxi/chain";
import { keepsakeProblem, passProblem } from "./paidProblem";
import { PAID_PROBLEMS, paidText } from "../play/passes/paidWords";

describe("passProblem and keepsakeProblem", () => {
  it("decode the season pass's refusals, the ones thrown before signing included", () => {
    expect(passProblem(new Error("NotInSeason()"))).toBe("notInSeason");
    expect(passProblem(new Error("AlreadyOwned()"))).toBe("alreadyOwned");
    expect(passProblem(new Error("PriceMoved()"))).toBe("priceMoved");
    // the market's refusal when the pass's grant or an item's copies run out
    expect(passProblem(new Error("reverted with the following reason: SoldOut()"))).toBe("soldOut");
    expect(passProblem(new Error("badAddress"))).toBe("badAddress");
  });
  it("decode the keepsakes' refusals by name or by selector", () => {
    expect(keepsakeProblem(new Error("TooEarly()"))).toBe("tooEarly");
    expect(keepsakeProblem(new Error("NotSaved()"))).toBe("notSaved");
    expect(keepsakeProblem(new Error("AlreadyMade()"))).toBe("alreadyMade");
    const data = encodeErrorResult({ abi: keepsakesAbi, errorName: "NotPetOwner" });
    expect(keepsakeProblem(new Error(`execution reverted: ${data}`))).toBe("notPetOwner");
    expect(keepsakeProblem(new Error("deviceKept"))).toBe("deviceKept");
    expect(keepsakeProblem(new Error("otherWallet"))).toBe("otherWallet");
  });
  it("name the wallet's own refusals", () => {
    for (const f of [passProblem, keepsakeProblem]) {
      expect(f(new Error("noWallet"))).toBe("noWallet");
      expect(f("User rejected the request.")).toBe("rejected");
      expect(f(new Error("notEnoughOkb"))).toBe("notEnoughOkb");
      expect(f(new Error("insufficient funds for gas * price + value"))).toBe("notEnoughOkb");
      expect(f(new Error("The current chain of the wallet (id: 1) does not match the target chain"))).toBe(
        "wrongNetwork",
      );
      expect(f(undefined)).toBe("failed");
    }
  });
  it("say every one in both languages, each saying what happened to the money where money was at stake", () => {
    for (const p of PAID_PROBLEMS) {
      for (const lang of ["en", "zh"] as const) expect(paidText(p, lang).length, `${p} ${lang}`).toBeGreaterThan(5);
    }
    for (const p of ["notInSeason", "alreadyOwned", "notEnoughOkb", "soldOut", "tooEarly", "alreadyMade"] as const) {
      expect(paidText(p, "en"), p).toMatch(/Nothing was taken/);
      expect(paidText(p, "zh"), p).toMatch(/没有扣任何东西/);
    }
  });
});
