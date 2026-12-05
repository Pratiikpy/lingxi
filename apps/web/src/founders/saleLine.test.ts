/** HB1-5: the founders page's sale line says who may buy in each phase; on the holders' day it read "On sale until…". */
import { describe, expect, it } from "vitest";
import { type SaleView, saleLine } from "./wall";

const base: SaleView = {
  price: "100000000000000000",
  supply: 419,
  left: 400,
  opens: 1796472000,
  holderEnds: 1796558400,
  closes: 1797681600,
  phase: "holders",
};

describe("the founders page's sale line (HB1-5)", () => {
  it("on the holders' day says only holders may buy, until when, and that everyone may after", () => {
    const en = saleLine(base, "en")!;
    expect(en).toMatch(/^Holders' day: until .+ only TapeOut holders .+ then everyone, until /);
    expect(en).not.toMatch(/^On sale until/);
    expect(saleLine(base, "zh")).toMatch(/^持有人日：到 .+只有 TapeOut 持有人/);
  });
  it("says the right thing before, in the open sale, when sold out and after", () => {
    expect(saleLine({ ...base, phase: "before" }, "en")).toMatch(/^The sale opens /);
    expect(saleLine({ ...base, phase: "open" }, "en")).toMatch(/^On sale to everyone/);
    expect(saleLine({ ...base, phase: "open", left: 0 }, "en")).toBe("Every founder egg has been sold.");
    expect(saleLine({ ...base, phase: "closed" }, "en")).toBeNull();
  });
});
