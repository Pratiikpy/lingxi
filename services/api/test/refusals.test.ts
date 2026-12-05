/**
 * HB1-7: a value that cannot name anything is refused one way on every route, 400 `invalid` with words. An invented
 * season week (2026-W99, a year's W53 that does not exist, a week not begun) was answered as an open, empty week, and
 * pet number 0 got three answers: no consents, an unknown pet, a bad request.
 */
import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { isIsoWeek } from "../src/refusals";
import { withSeason } from "../src/routes/season";
import { createSeasonStore } from "../src/season";
import { withHistory } from "../src/routes/chainReads";
import { withConsents } from "../src/consents";
import { createPapersStore, withPapers } from "../src/papers";
import { withAgentApi } from "../src/agentApi";
import { createAgentStore } from "../src/agents";
import { RateLimiter } from "../src/limit";

const NOW = Date.UTC(2026, 11, 5, 12);

describe("weeks that exist (HB1-7)", () => {
  it("ISO weeks only: W01 to the year's last, never W00, W99 or a W53 the year lacks", () => {
    for (const w of ["2026-W01", "2026-W49", "2026-W53", "2020-W53"]) expect(isIsoWeek(w), w).toBe(true);
    for (const w of ["2026-W00", "2026-W99", "2027-W53", "2026-W1", "2026W49", "26-W49"])
      expect(isIsoWeek(w), w).toBe(false);
  });
});

describe("the season's week route refuses a week that is not real (HB1-7)", () => {
  const app = withSeason(
    new Hono(),
    createSeasonStore(undefined, () => NOW),
    undefined,
    () => NOW,
  );
  const get = async (w: string) => {
    const r = await app.request(`/api/season/${w}`);
    return { status: r.status, body: (await r.json()) as { ok: boolean; reason?: string; detail?: string } };
  };

  it("an impossible week is 400 invalid, with words", async () => {
    for (const w of ["2026-W99", "2027-W53", "2026-W00", "nonsense"]) {
      const r = await get(w);
      expect(r.status, w).toBe(400);
      expect(r.body).toMatchObject({ ok: false, reason: "invalid", detail: expect.stringMatching(/is not a week/) });
    }
  });

  it("a week not begun is 400 invalid, naming this week", async () => {
    const r = await get("2030-W01");
    expect(r.status).toBe(400);
    expect(r.body.detail).toBe("the week 2030-W01 has not begun; this week is 2026-W49");
  });

  it("this week, a past week and 'current' are still answered", async () => {
    for (const w of ["current", "2026-W49", "2026-W40"]) expect((await get(w)).body.ok, w).toBe(true);
  });
});

describe("pet number 0 gets one answer everywhere (HB1-7)", () => {
  const app = new Hono();
  withHistory(app, { history: () => null, head: () => 1 } as never);
  withConsents(app, { of: () => [], head: () => 1 });
  withPapers(app, createPapersStore(undefined), {
    ownerOf: async () => "0x0000000000000000000000000000000000000001",
    sellerOf: async () => null,
  });
  withAgentApi(app, {
    agents: createAgentStore(undefined, () => NOW),
    seasons: createSeasonStore(undefined, () => NOW),
    limiter: new RateLimiter(10_000, 60_000),
    chain: { pub: {} as never, deployment: {} as never },
  });

  it("history, consents, papers and the agents' pet read all say 400 invalid, with the same words", async () => {
    for (const path of [
      "/api/pets/0/history",
      "/api/consents/0",
      "/api/papers/0",
      "/api/v1/pets/0",
      "/api/v1/pets/0/brain",
      "/api/pets/007/history",
      "/api/consents/01",
    ]) {
      const r = await app.request(path);
      expect(r.status, path).toBe(400);
      expect(await r.json(), path).toEqual({
        ok: false,
        reason: "invalid",
        detail: "a pet number is a whole number from 1, such as 7",
      });
    }
  });
});
