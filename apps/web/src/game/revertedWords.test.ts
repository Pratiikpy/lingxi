/** O18 (F10): a paid call X Layer mined and turned down spent its network fee, and the screen says so, never "nothing changed". */
import { describe, expect, it } from "vitest";
import { RevertedOnChain } from "@lingxi/chain";
import { passProblem, keepsakeProblem } from "./paidProblem";
import { founderProblem } from "./founderProblem";

describe("a paid call turned down on chain (O18)", () => {
  it("is told as a spent fee for founder eggs, passes and keepsakes", () => {
    const e = new RevertedOnChain("purchase", `0x${"aa".repeat(32)}`);
    expect(founderProblem(e)).toBe("revertedOnChain");
    expect(passProblem(e)).toBe("revertedOnChain");
    expect(keepsakeProblem(e)).toBe("revertedOnChain");
  });
});
