/**
 * Code the game's start-up does not carry, fetched once the game is up (P3): the panels drawn on first use (play/Lazy.tsx)
 * and viem's client half (chainClient.ts) register here, and the play page starts the warm-up, so a tap or a first read
 * of X Layer later finds its code already here, even on a slow phone.
 */

/** The main panels of the sheets the tabs open, fetched before everything else (T16-3). */
const soon: Array<() => Promise<unknown>> = [];
const waiting: Array<() => Promise<unknown>> = [];

/**
 * Adds code to fetch in the warm-up. T16-3: the warm-up fetches one module at a time, in the order they were added, so
 * on a slow device the Mind tab, pressed a second after hatching, still found its panel behind the X Layer client and
 * smaller panels and showed "One moment, getting it ready" for 237 ms. A sheet's main panel (`first`) is fetched before
 * the rest, in the order those were added.
 */
export function warmLater(load: () => Promise<unknown>, { first = false }: { first?: boolean } = {}): void {
  (first ? soon : waiting).push(load);
}

/**
 * How long after the game is up its deferred code starts to arrive, unless the player touches the screen first. HB3-1:
 * soon after the first paint (it was 6 s), so the sheets' code is here before most first taps; it still waits for idle
 * moments and fetches one module at a time, so the room's own start is not slowed.
 */
export const WARM_AFTER_MS = 2000;

/**
 * Fetches everything registered with warmLater, one at a time in idle moments, once the game has been up a while or the
 * player first touches it, so a tap or a first read of X Layer later finds its code here even on a slow phone. Returns a
 * stop function.
 */
export function warmDeferred(): () => void {
  let stopped = false;
  let started = false;
  const idle = (f: () => void) =>
    "requestIdleCallback" in window ? requestIdleCallback(() => f(), { timeout: 2000 }) : setTimeout(f, 50);
  const next = () => {
    if (stopped) return;
    const load = soon.shift() ?? waiting.shift();
    if (load)
      load().then(
        () => idle(next),
        () => idle(next),
      );
  };
  const start = () => {
    if (started || stopped) return;
    started = true;
    window.removeEventListener("pointerdown", start);
    idle(next);
  };
  const timer = setTimeout(start, WARM_AFTER_MS);
  window.addEventListener("pointerdown", start, { once: true });
  return () => {
    stopped = true;
    clearTimeout(timer);
    window.removeEventListener("pointerdown", start);
  };
}
