import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createJobs } from "../src/jobs";
import { startKeepsakes } from "../src/boot/seasons";
import { createSeasonStore } from "../src/season";
import type { BrainRelayer } from "../src/relayer";

describe("the season keepsakes job", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  // HB8-10: the health report's jobsRan waits for every job's first pass, and the suites start once it is done; the
  // keepsakes ran first under a name of their own, so the ten-minute job itself stayed unrun for ten minutes and every
  // server the end-to-end suite started stood idle that long
  it("has its first pass done well within a minute of the start (HB8-10)", async () => {
    const jobs = createJobs(() => {});
    startKeepsakes({
      jobs,
      chainCtx: undefined,
      relayer: {} as BrainRelayer,
      seasons: createSeasonStore(),
    });
    expect(jobs.status().map((j) => j.name)).toEqual(["season keepsakes"]);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(jobs.status().every((j) => j.lastOk !== undefined || j.failures > 0)).toBe(true);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(jobs.status()[0]!.runs).toBe(2);
    jobs.stop();
  });
});
