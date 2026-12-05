// @vitest-environment happy-dom
/**
 * HB8-5: a daily or the weekly gift is cashed only for a day the server's clock has confirmed. While /api/time cannot
 * be reached care goes on, but a clock record pushed a day ahead does not pay for a day that has not come.
 */
import { afterEach, describe, expect, it } from "vitest";
import { QUEST_BY_ID } from "@lingxi/world";
import { CLOCK_KEY } from "./clock";
import { type Net, json, leave, offline, visit } from "./testGame";
import { memoryStorage } from "./testStorage";

const T0 = Date.UTC(2026, 11, 5, 9, 0, 0);
const DAY = 24 * 3_600_000;

/** A server that tells the real time, on whichever door the game asks (its /api/time, or X Layer's latest block). */
const answering =
  (real: number): Net =>
  async (url) =>
    String(url).includes("/api/time")
      ? json({ now: real })
      : json({ jsonrpc: "2.0", id: 1, result: { timestamp: `0x${Math.floor(real / 1000).toString(16)}` } });

async function open(net: Net, storage = memoryStorage()) {
  const v = await visit({ at: T0, storage, net });
  const { useGame } = await import("./store");
  const { useWorld } = await import("./world");
  const quests = await import("./quests");
  const { clock } = await import("./gameClock");
  await clock.sync();
  useGame.getState().hatch("gentle", "Kiri");
  return { ...v, useGame, useWorld, quests, clock };
}

/** Today's "Three pats" taken on and done. */
function patsDone(g: Awaited<ReturnType<typeof open>>) {
  const w = g.useWorld.getState().world;
  const day = g.quests.confirmedDay() ?? "";
  const today = { day: w.quests?.today?.day ?? day, offered: ["d-pats"], done: [] };
  // today's three are the world's own roll (its seed is random): here today holds only "Three pats", not yet taken
  const active = Object.fromEntries(Object.entries(w.quests?.active ?? {}).filter(([id]) => id !== "d-pats"));
  g.useWorld.getState().setWorld({ ...w, quests: { done: {}, ...(w.quests ?? {}), active, today } } as never);
  expect(g.quests.takeQuest("d-pats")).toBe(true);
  for (let i = 0; i < 3; i++) g.useGame.getState().act({ kind: "pet" });
  expect(g.quests.statusOf(QUEST_BY_ID["d-pats"]!)).toBe("ready");
}

afterEach(() => leave());

describe("a day's rewards wait for the server's clock (HB8-5)", () => {
  it("pays a daily for today once the server has answered", async () => {
    const g = await open(answering(T0));
    g.quests.rollToday();
    expect(g.quests.todayConfirmed()).toBe(true);
    patsDone(g);
    const coins = g.useWorld.getState().world.coins;
    expect(g.quests.handIn("d-pats")).not.toBeNull();
    expect(g.useWorld.getState().world.coins).toBe(coins + 10);
  });

  it("a clock record pushed a day ahead offline moves the day but pays neither its daily nor a weekly gift", async () => {
    // a visit the server confirmed, then the record edited two days ahead while the server cannot be reached
    const storage = memoryStorage();
    storage.setItem(CLOCK_KEY, JSON.stringify({ offset: 2 * DAY, seen: T0 + 2 * DAY, confirmed: T0 - 3_600_000 }));
    const g = await open(offline, storage);
    expect(g.clock.now()).toBeGreaterThanOrEqual(T0 + 2 * DAY);
    g.quests.rollToday();
    const today = g.useWorld.getState().world.quests!.today!.day;
    expect(today > g.quests.confirmedDay()!).toBe(true);
    expect(g.quests.todayConfirmed()).toBe(false);
    patsDone(g);
    const coins = g.useWorld.getState().world.coins;
    expect(g.quests.handIn("d-pats")).toBeNull();
    expect(g.useWorld.getState().world.coins).toBe(coins);
    // six real days and the pushed one: seven days, but only six the server has confirmed
    const w = g.useWorld.getState().world;
    const real = ["2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"];
    g.useWorld.getState().setWorld({ ...w, quests: { ...w.quests!, days: [...real, today] } } as never);
    expect(g.quests.weeklyGiftsConfirmed()).toBe(0);
    expect(g.quests.takeWeeklyGift()).toBe(false);
    expect(g.useWorld.getState().world.coins).toBe(coins);
    // the same six with a seventh real day: the gift opens
    g.useWorld.getState().setWorld({ ...w, quests: { ...w.quests!, days: [...real, "2026-12-04"] } } as never);
    expect(g.quests.weeklyGiftsConfirmed()).toBe(1);
    expect(g.quests.takeWeeklyGift()).toBe(true);
  });

  it("care goes on offline, and a player who never reached the server cashes nothing until it answers", async () => {
    const g = await open(offline);
    g.quests.rollToday();
    expect(g.quests.confirmedDay()).toBeNull();
    patsDone(g);
    expect(g.quests.handIn("d-pats")).toBeNull();
    // the server answers: today is confirmed, and the daily is handed in
    g.net.mockImplementation(answering(T0));
    expect(await g.clock.sync()).toBe(true);
    expect(g.quests.todayConfirmed()).toBe(true);
    expect(g.quests.handIn("d-pats")).not.toBeNull();
  });
});
