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
 * smaller panels and showed "One moment, getting it ready" for 237 ms. The panel marked `first` is fetched before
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
 * HB9-9: the longest the warm-up waits for an idle moment before fetching the next module anyway. A game that is always
 * drawing something is never idle, so each module waited out the whole timeout: at 2 s a module, the forty-odd in the
 * queue took over a minute, and on CI the quest book, pressed about a minute in, still showed "One moment, getting it
 * ready" for 291 ms. At 300 ms the queue is done in about twelve seconds on a page that never rests, and a page that
 * does rest still fetches in its idle moments.
 */
export const WARM_IDLE_MS = 300;

/**
 * Fetches everything registered with warmLater, one at a time in idle moments, once the game has been up a while or the
 * player first touches it, so a tap or a first read of X Layer later finds its code here even on a slow phone. Returns a
 * stop function.
 */
export function warmDeferred(): () => void {
  let stopped = false;
  let started = false;
  const idle = (f: () => void) =>
    "requestIdleCallback" in window ? requestIdleCallback(() => f(), { timeout: WARM_IDLE_MS }) : setTimeout(f, 50);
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
