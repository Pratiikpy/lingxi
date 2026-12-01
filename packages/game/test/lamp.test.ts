/**
 * Row M: the lamp's levels, at each line and one unit either side, and FAB said as a person reads it.
 */
import { describe, expect, it } from "vitest";
import { FAB_UNIT, fabText, lampLevel, toNextLevel } from "../src/lamp";

const fab = (whole: number) => BigInt(whole) * FAB_UNIT;

describe("the miner's lamp", () => {
  it("is dark with no claim and lit by any claim at all", () => {
    expect(lampLevel(0n)).toBe(0);
    expect(lampLevel(1n)).toBe(1);
  });

  it("brightens at 10, 200 and 2,000 FAB, exactly at each line", () => {
    for (const [line, level] of [
      [10, 2],
      [200, 3],
      [2_000, 4],
    ] as const) {
      expect(lampLevel(fab(line) - 1n), `just under ${line}`).toBe(level - 1);
      expect(lampLevel(fab(line)), `at ${line}`).toBe(level);
      expect(lampLevel(fab(line) + 1n), `just over ${line}`).toBe(level);
    }
    expect(lampLevel(fab(11_345))).toBe(4);
  });

  it("says FAB in whole FAB with up to two decimals, and how far the next level is", () => {
    expect(fabText(fab(10))).toBe("10");
    expect(fabText(65_731_703_673n)).toBe("657.31");
    expect(fabText(150_000_000n)).toBe("1.5");
    expect(fabText(999n)).toBe("0");
    expect(fabText(1_134_501_912_117n)).toBe("11,345.01");
    expect(toNextLevel(0n)).toBe(1n);
    expect(toNextLevel(fab(9))).toBe(fab(1));
    expect(toNextLevel(fab(2_000))).toBeNull();
  });
});
