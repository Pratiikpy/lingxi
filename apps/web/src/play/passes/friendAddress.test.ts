/** P47-15: the friend's whole address is shown, grouped, before paying; nothing until it is a well-formed address. */
import { describe, expect, it } from "vitest";
import { fullAddress } from "./PassCard";

describe("a friend's address before paying (P47-15)", () => {
  it("is shown whole, in groups of four, whatever its case", () => {
    const a = "0x83240ae16af4c76637d51ab0ef2a42a8df776361";
    expect(fullAddress(a)).toBe("0x 8324 0ae1 6af4 c766 37d5 1ab0 ef2a 42a8 df77 6361");
    expect(
      fullAddress(`  ${a.toUpperCase().replace("0X", "0x")}  `)!
        .replace(/ /g, "")
        .toLowerCase(),
    ).toBe(a);
  });
  it("shows nothing for a partial or malformed address", () => {
    expect(fullAddress("0x8324")).toBeNull();
    expect(fullAddress("")).toBeNull();
    expect(fullAddress("0xzz240ae16af4c76637d51ab0ef2a42a8df776361")).toBeNull();
  });
});
