/**
 * HB7-6 (X05): a BEM purchase turned down in the wallet. Played with Rabby on the fork, the item shop said "That didn't
 * go through: User rejected the request." (the wallet's English in either language), the same after an approval had
 * been signed and its exact BEM allowance left standing.
 */
import { describe, expect, it } from "vitest";
import { bemFailure } from "./bemFailure";

describe("a BEM screen's words for a purchase that did not go through (HB7-6)", () => {
  it("says a turned-down purchase was not signed, in the player's language, and that an allowance given stays", () => {
    for (const said of ["User rejected the request.", "MetaMask Tx Signature: User denied transaction signature."]) {
      const en = bemFailure(said, "en");
      expect(en).toContain("wasn't signed, so nothing was bought");
      expect(en).toContain("no second approval");
      expect(en).not.toContain("User");
      const zh = bemFailure(said, "zh");
      expect(zh).toContain("购买没有签名");
      expect(zh).not.toMatch(/[A-Za-z]{4}/);
    }
  });

  it("keeps the first line of anything else", () => {
    expect(bemFailure("execution reverted: SoldOut()\nmore", "en")).toBe(
      "That didn't go through: execution reverted: SoldOut()",
    );
  });
});
