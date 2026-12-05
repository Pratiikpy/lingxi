/**
 * The game's one clock, as the pages use it (clock.ts holds the rules). Everything the game times (a pet's beats, a
 * day's rewards, a shift's pay, a sitting's end) reads `now()`, never the device clock directly. The time it trusts is
 * the game server's; the on-chain copy, which has no server, takes the time of X Layer's latest block instead.
 */

import { create } from "zustand";
import { createClock } from "./clock";
import { keepInTime, savedClock, serverTime } from "./clockSources";
import { saveWrite } from "./saveRuntime";

/** Bumped each time the server's time is taken, so a screen that shows what it has vouched for draws again (HB8-5). */
export const useClockSynced = create<{ n: number }>(() => ({ n: 0 }));

export const clock = createClock({
  wall: () => Date.now(),
  mono: () => performance.now(),
  storage: savedClock,
  write: (k, v) => void saveWrite(k, v),
  serverTime,
  onSynced: () => useClockSynced.setState((s) => ({ n: s.n + 1 })),
});

/** The latest moment the server (or, on the on-chain copy, X Layer) has vouched for; 0 before it ever answered. */
export const confirmedAt = (): number => clock.confirmedAt();

/** The game's time now, in milliseconds since the epoch. */
export const now = (): number => clock.now();

/**
 * Asks the server for the time now, again every half hour and whenever the page comes back into view. Resolves once
 * the first answer is in, or after a moment without one: the game never waits long.
 */
export const startClock = keepInTime(clock);
