/**
 * HB3-2, HB3-3: an open sheet's height follows what it holds, and it changed in one frame when that changed: the spar
 * sheet snapped from half height to almost full as the fight's result appeared (the ring jumped up 320 px), and a sheet
 * whose panel arrived late jumped to full height. Now the sheet moves from the height it had to the one it takes in one
 * animated move. The sheet's own layout is untouched: the move is a height held for its few frames, then let go.
 */

/** How long the move takes, in ms. */
export const SMOOTH_HEIGHT_MS = 260;
/** A change smaller than this (a line's rounding) is left alone. */
const MIN_CHANGE_PX = 2;

/** Watches `el` and moves it smoothly between heights; returns the stop. Does nothing with reduced motion. */
export function smoothHeight(el: HTMLElement, reduce: boolean): () => void {
  if (reduce || typeof ResizeObserver === "undefined" || typeof el.animate !== "function") return () => {};
  let shown = el.getBoundingClientRect().height;
  let moving: Animation | null = null;
  const moveTo = (to: number) => {
    const from = shown;
    shown = to;
    // the first size the sheet takes is where it starts, not a change
    if (from === 0 || Math.abs(to - from) < MIN_CHANGE_PX) return;
    moving = el.animate([{ height: `${from}px` }, { height: `${to}px` }], {
      duration: SMOOTH_HEIGHT_MS,
      easing: "cubic-bezier(0.32, 0.72, 0, 1)",
    });
    const done = () => {
      moving = null;
      // what it holds changed again during the move: on to the height it takes now, from where the move ended
      const now = el.getBoundingClientRect().height;
      if (Math.abs(now - shown) >= MIN_CHANGE_PX) moveTo(now);
    };
    moving.onfinish = done;
    moving.oncancel = () => (moving = null);
  };
  const ro = new ResizeObserver(() => {
    // during a move the sizes seen are the move's own frames; its end looks again
    if (moving) return;
    moveTo(el.getBoundingClientRect().height);
  });
  ro.observe(el);
  return () => {
    ro.disconnect();
    moving?.cancel();
  };
}
