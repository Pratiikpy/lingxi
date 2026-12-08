/** Plan 47 A4, A5: what a season-pass or keepsake screen says went wrong, from the contract's refusal or the wallet. */
import { describe, expect, it } from "vitest";
import { encodeErrorResult } from "viem";
import { CancelledInWallet, StillPending, keepsakesAbi } from "@lingxi/chain";
import { keepsakeProblem, passProblem } from "./paidProblem";
import { founderProblem } from "./founderProblem";
import { problemText } from "../play/founders/founderWords";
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
  it("tell a purchase sent and not confirmed yet as on its way, never as nothing changed (HB8-18)", () => {
    for (const f of [passProblem, keepsakeProblem]) expect(f(new StillPending("pass", "0xaa"))).toBe("stillPending");
    expect(founderProblem(new StillPending("purchase", "0xaa"))).toBe("stillPending");
    for (const t of [paidText("stillPending", "en"), problemText("stillPending", "en")]) {
      expect(t).toContain("isn't confirmed yet");
      expect(t).not.toMatch(/nothing changed|nothing was taken/i);
    }
    expect(paidText("stillPending", "zh")).toContain("还没有确认");
    expect(problemText("stillPending", "zh")).toContain("还没有确认");
  });
  it("tell a purchase cancelled in the wallet as cancelled, never as turned down or as nothing changed (HB7-4)", () => {
    const cancelled = new CancelledInWallet("pass", "0xaa", "0xbb");
    for (const f of [passProblem, keepsakeProblem]) expect(f(cancelled)).toBe("cancelledInWallet");
    expect(founderProblem(new CancelledInWallet("purchase", "0xaa", "0xbb"))).toBe("cancelledInWallet");
    expect(paidText("cancelledInWallet", "en")).toBe(
      "It was cancelled in your wallet before X Layer took it, so nothing was bought; only the cancel's small network fee was spent.",
    );
    expect(paidText("cancelledInWallet", "zh")).toContain("在钱包里被取消了");
    expect(problemText("cancelledInWallet", "en")).toContain("cancelled in your wallet");
    expect(problemText("cancelledInWallet", "zh")).toContain("在钱包里被取消了");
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
