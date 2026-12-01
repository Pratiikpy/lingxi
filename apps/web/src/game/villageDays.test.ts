// @vitest-environment happy-dom
/**
 * Row V: the green's acts on the day's page. Only what is noted is kept, on the player's own day by the game's clock;
 * a second proposal adds to the first; pages older than two weeks go; a damaged page reads as none.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const clock = { t: Date.UTC(2026, 11, 12, 10) };
vi.mock("./gameClock", () => ({ now: () => clock.t }));

const rule = (w: number) => ({ when: { hunger: [3] }, then: { want: w, mood: 2 } });

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  const { claimTheGame } = await import("./saveRuntime");
  await claimTheGame();
});

describe("the green's acts on the day's page", () => {
  it("keeps what was done today, on the player's day", async () => {
    const { noteVillageDay, readVillageDays, localDayOf } = await import("./villageDays");
    noteVillageDay({ fed: true });
    noteVillageDay({ proposed: rule(1) });
    noteVillageDay({ proposed: rule(2) });
    noteVillageDay({ voted: rule(2) });
    expect(readVillageDays()[localDayOf(clock.t)]).toEqual({
      fed: true,
      proposed: [rule(1), rule(2)],
      voted: rule(2),
    });
  });

  it("lets pages older than two weeks go, and reads a damaged page as none", async () => {
    const { noteVillageDay, readVillageDays, localDayOf } = await import("./villageDays");
    const first = localDayOf(clock.t);
    noteVillageDay({ petted: true });
    clock.t += 15 * 86_400_000;
    noteVillageDay({ fed: true });
    const days = readVillageDays();
    expect(Object.keys(days)).toEqual([localDayOf(clock.t)]);
    expect(days[first]).toBeUndefined();
    localStorage.setItem("lingxi.villageDays.v1", "not json");
    expect(readVillageDays()).toEqual({});
  });
});
