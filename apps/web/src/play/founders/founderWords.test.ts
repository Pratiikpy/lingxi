/** Plan 47 A3, done check 7: every reason a founder screen gives reads in both languages, and says something real. */
import { describe, expect, it } from "vitest";
import { PROBLEMS, problemText } from "./founderWords";
import { asProblem } from "./FounderTaskNote";

describe("the founder screens' refusals", () => {
  it("every problem has English and Chinese words, different from each other", () => {
    for (const p of PROBLEMS) {
      const en = problemText(p, "en");
      const zh = problemText(p, "zh");
      expect(en.length, p).toBeGreaterThan(10);
      expect(zh, p).toMatch(/[一-鿿]/);
      expect(en).not.toBe(zh);
    }
  });
  it("names every case done check 7 lists", () => {
    for (const p of [
      "noWallet",
      "wrongNetwork",
      "rejected",
      "notEnoughOkb",
      "soldOut",
      "saleClosed",
      "notOpen",
      "notEggOwner",
      "alreadyFounder",
      "deviceKept",
    ] as const)
      expect(PROBLEMS).toContain(p);
  });
  it("a refusal that takes nothing says nothing was taken", () => {
    for (const p of ["soldOut", "saleClosed", "walletFull", "priceMoved", "notEnoughOkb", "noHolderWay"] as const) {
      expect(problemText(p, "en")).toMatch(/Nothing was taken/);
      expect(problemText(p, "zh")).toMatch(/没有扣任何东西/);
    }
  });
  it("reads the chain store's words as a problem", () => {
    expect(asProblem("alreadyFounder")).toBe("alreadyFounder");
    expect(asProblem("noAccount")).toBe("noWallet");
    expect(asProblem("User rejected the request.")).toBe("rejected");
    expect(asProblem("something odd")).toBe("failed");
    expect(asProblem(undefined)).toBe("failed");
  });
});
