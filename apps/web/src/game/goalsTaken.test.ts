// @vitest-environment happy-dom
/**
 * HB8-6: a finished goal's gifts were recorded only in the save, so restoring a save file made before they were taken
 * let them be taken again. The gifts taken are now kept on the device too, outside the save file, where a restore does
 * not reach; still once per player per goal.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { GOALS } from "@lingxi/world";
import { leave, reload, visit } from "./testGame";

const T0 = Date.UTC(2026, 11, 5, 9, 0, 0);
const g = GOALS[0]!;

async function open(storage?: Parameters<typeof reload>[0]) {
  const v = storage ? await reload(storage, { at: T0 }) : await visit({ at: T0 });
  const { useGame } = await import("./store");
  const { useWorld } = await import("./world");
  const goals = await import("./goals");
  // the goal complete on X Layer, and this player one of those who gave
  goals.useGoals.setState({
    status: "ready",
    reports: {
      [g.id]: {
        id: g.id,
        state: "complete",
        total: g.target,
        tiers: [25, 50, 75, 100],
        contributors: 3,
        top: [],
        mine: 5,
      },
    },
  });
  return { ...v, useGame, useWorld, goals };
}

afterEach(() => leave());

describe("a finished goal's gifts after a save file is restored (HB8-6)", () => {
  it("are not taken again from a save made before they were taken", async () => {
    const a = await open();
    a.useGame.getState().hatch("gentle", "Kiri");
    // a player of some days: their world is in storage (a new world is written at its first change)
    a.useWorld.getState().setWorld({ ...a.useWorld.getState().world });
    const { saveKeysOf } = await import("./saveFile");
    // the save file, made before the gifts are taken
    const file = saveKeysOf(a.storage);
    const before = a.useWorld.getState().world.coins;
    expect(a.goals.takeGoalTiers(g.id)).not.toBeNull();
    expect(a.goals.takeGoalEveryone(g.id)).not.toBeNull();
    const after = a.useWorld.getState().world.coins;
    expect(after).toBeGreaterThan(before);
    // the device's record is not part of a save file
    expect(Object.keys(saveKeysOf(a.storage))).not.toContain(a.goals.GOALS_TAKEN_KEY);
    // the file is restored, as the Save sheet does, and the page reloads
    const { restoreFrom } = await import("./move");
    vi.spyOn(location, "reload").mockImplementation(() => {});
    expect(restoreFrom(file)).toBe(true);
    const b = await open(a.storage);
    expect(b.useWorld.getState().world.coins).toBe(before);
    expect(b.goals.waitingIn(g.id)).toEqual({ tiers: [], everyone: false });
    expect(b.goals.takeGoalTiers(g.id)).toBeNull();
    expect(b.goals.takeGoalEveryone(g.id)).toBeNull();
    expect(b.useWorld.getState().world.coins).toBe(before);
  });

  it("are still taken once by another player on the same device (another world)", async () => {
    const a = await open();
    a.useGame.getState().hatch("gentle", "Kiri");
    expect(a.goals.takeGoalTiers(g.id)).not.toBeNull();
    expect(a.goals.takeGoalTiers(g.id)).toBeNull();
    // a different world (its own seed) has its own gifts to take
    const w = a.useWorld.getState().world;
    a.useWorld.getState().setWorld({ ...w, seed: `${w.seed}-other`, goals: { tiers: {}, everyone: [] } });
    expect(a.goals.takeGoalTiers(g.id)).not.toBeNull();
    expect(a.goals.takeGoalTiers(g.id)).toBeNull();
  });
});
