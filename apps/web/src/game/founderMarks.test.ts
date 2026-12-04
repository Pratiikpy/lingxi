/** Plan 47 A3: this device's pets' founder numbers come from their chain records and nowhere else. */
import { describe, expect, it } from "vitest";
import { marksFromRecords, useFounderMarks } from "./founderMarks";
import { vouchedFounder } from "./live";

describe("founder marks", () => {
  it("follow the chain records: a number marks a pet, none or 0 does not", () => {
    marksFromRecords({ "1": { founder: 5 }, "2": {}, "3": { founder: 0 } });
    expect(useFounderMarks.getState().byPet).toEqual({ "1": 5 });
    marksFromRecords({});
    expect(useFounderMarks.getState().byPet).toEqual({});
  });
  it("another player's number is taken only as a whole number the server sends", () => {
    expect(vouchedFounder(12)).toBe(12);
    for (const bad of [0, -3, 1.5, "7", null, undefined, Number.NaN, 1e9]) expect(vouchedFounder(bad)).toBeUndefined();
  });
});
