/** Plan 47 A3: the founders' wall shows only what has the server's shape, sorted by number, each number once. */
import { describe, expect, it } from "vitest";
import { foundersFrom } from "./wall";

const tx = `0x${"ab".repeat(32)}`;
const f = (number: number, extra: Record<string, unknown> = {}) => ({
  number,
  petId: String(100 + number),
  name: `Pet ${number}`,
  line: "bold",
  at: 1_765_000_000,
  block: 1,
  tx,
  hatched: true,
  owner: "0x1234…abcd",
  egg: null,
  ...extra,
});

describe("foundersFrom", () => {
  it("reads the server's answer, lowest number first", () => {
    const got = foundersFrom({
      ok: true,
      contract: "0x0000000000000000000000000000000000000001",
      indexedTo: 5,
      sale: {
        price: "100000000000000000",
        supply: 419,
        reserve: 19,
        perWallet: 2,
        sold: 3,
        gifted: 0,
        used: 2,
        left: 397,
        opens: 1,
        holderEnds: 2,
        closes: 3,
        phase: "open",
      },
      founders: [f(3), f(1, { line: "nope", hatched: false })],
    });
    expect(got?.founders.map((x) => x.number)).toEqual([1, 3]);
    expect(got?.founders[0]?.line).toBeNull();
    expect(got?.founders[0]?.hatched).toBe(false);
    expect(got?.sale?.left).toBe(397);
  });
  it("is empty, not an error, before the eggs are deployed", () => {
    expect(foundersFrom({ ok: true, contract: null, indexedTo: null, sale: null, founders: [] })).toEqual({
      contract: null,
      sale: null,
      founders: [],
    });
  });
  it("drops what does not have the shape, and a number given twice", () => {
    const got = foundersFrom({
      ok: true,
      contract: null,
      sale: { price: "x" },
      founders: [f(2), f(2), f(0), f(4, { tx: "0x12" }), f(5, { petId: "abc" }), null, 7],
    });
    expect(got?.founders.map((x) => x.number)).toEqual([2]);
    expect(got?.sale).toBeNull();
  });
  it("is no answer when the server says it failed", () => {
    expect(foundersFrom({ ok: false })).toBeNull();
    expect(foundersFrom("nope")).toBeNull();
  });
});
