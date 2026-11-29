/** R109: the status check says what is wrong with the daily backup, a prune that keeps failing among it. */
import { describe, expect, it } from "vitest";
import { backupProblem } from "./lib/backupVerdict.mts";

const good = { ageHours: 3, local: true, drive: true, error: null };

describe("what the status check says of the daily backup (R109)", () => {
  it("nothing, for a backup that reached both places today", () => {
    expect(backupProblem(good)).toBeNull();
  });
  it("a copy missing, or a backup too old, as before", () => {
    expect(backupProblem({ ...good, drive: false, error: "couldn't list directory" })).toBe(
      "backup 3h old, local true, drive false: couldn't list directory",
    );
    expect(backupProblem({ ...good, ageHours: 30 })).toMatch(/^backup 30h old/);
    expect(backupProblem(null)).toBe("backup never ran");
  });
  it("a prune of old Drive copies that failed, though both copies were made", () => {
    expect(backupProblem({ ...good, error: "older Drive copies not removed: rate limit" })).toBe(
      "backup 3h old, local true, drive true: older Drive copies not removed: rate limit",
    );
  });
});
