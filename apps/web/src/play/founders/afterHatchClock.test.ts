// @vitest-environment happy-dom
/**
 * HB4-11: a pet hatched from a founder egg is found by its birth time, which is the game's clock (the server's), while the
 * egg screen took the moment of the press from the device's own clock. On a device whose clock ran more than a minute
 * ahead of the server's, the newborn was never found: the egg stayed unused, no hatch was sent, and the note said the
 * founder keep had failed. Seen in journey 35 (W33), whose game clock is the fork's latest block, minutes behind the PC's.
 */
import { create } from "zustand";
import { afterEach, describe, expect, it, vi } from "vitest";

/** the game's clock, five minutes behind the device's */
const BEHIND_MS = 5 * 60_000;
const gameNow = () => Date.now() - BEHIND_MS;
const pressedAt = Date.now();
const pet = { name: "Dawn", line: "gentle", bornAt: gameNow() };
const kept: unknown[] = [];
const fakeGame = create(() => ({ pet }));
const fakeChain = create<{ record: unknown; error: string | null; keep: (p: unknown, egg: bigint) => Promise<void> }>(
  (set) => ({
    record: null,
    error: null,
    keep: async (p, egg) => {
      kept.push({ p, egg });
      set({ record: { petId: "7", founder: 1 }, error: null });
    },
  }),
);
vi.mock("../../game/store", () => ({ useGame: fakeGame }));
vi.mock("../../game/chain", () => ({ useChain: fakeChain }));
vi.mock("../../game/gameClock", () => ({ now: gameNow }));

afterEach(async () => {
  vi.useRealTimers();
  const { useFounderMarks } = await import("../../game/founderMarks");
  useFounderMarks.setState({ byPet: {}, task: null });
});

describe("a founder hatch on a device whose clock is ahead of the game's (HB4-11)", () => {
  it("finds the newborn on the game's clock and keeps it from the egg", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "Date"], now: pressedAt + 1_000 });
    const { keepNewbornAsFounder } = await import("./afterHatch");
    const { useFounderMarks } = await import("../../game/founderMarks");
    const done = keepNewbornAsFounder(1, pet.name, pet.line, pressedAt);
    await vi.advanceTimersByTimeAsync(31_000);
    await done;
    expect(kept).toEqual([{ p: pet, egg: 1n }]);
    expect(useFounderMarks.getState().task).toMatchObject({ egg: 1, name: "Dawn", state: "done" });
  });
});
