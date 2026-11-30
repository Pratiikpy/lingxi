/**
 * Where the circuit view writes its labels (BrainView). Each label wants to sit at its pins, but sixteen input pins and
 * eight memory cells share one column: on a short room (a 360 by 740 phone gives the circuit 95 px) their labels lay on
 * each other, and the outputs' names on their values (P5, the play-test, 2026-11-30). Here the labels keep at least a
 * line apart within the canvas, as near their pins as that allows, and the type is made smaller, never below a floor a
 * phone still reads, only when the canvas cannot hold them at their own size.
 */

/** The labels' own size, and the smallest they are drawn. */
export const LABEL_PX = 11;
export const LABEL_MIN_PX = 8;
/** A line of labels: their size and the space between two of them. */
const LEADING = 1.2;

/** The size that lets `n` labels, a line apart, fit between `lo` and `hi`: their own size, or less down to the floor. */
export function labelSize(n: number, lo: number, hi: number, base = LABEL_PX, floor = LABEL_MIN_PX): number {
  if (n <= 1) return base;
  const room = (hi - lo) / (n - 1);
  return Math.max(floor, Math.min(base, room / LEADING));
}

/** The size for `n` items of `lines` lines each and `extra` px between items, between `lo` and `hi`. */
export function itemSize(n: number, lines: number, extra: number, lo: number, hi: number): number {
  const per = (hi - lo) / Math.max(1, n) - extra;
  return Math.max(LABEL_MIN_PX, Math.min(LABEL_PX, per / (lines * LEADING)));
}

/** The space a label of `size` keeps from the next. */
export const lineOf = (size: number): number => size * LEADING;

/**
 * Each wanted height moved the least it can so that no two are closer than `gap` and all lie between `lo` and `hi`,
 * order kept: first pushed down from the top, then up from the bottom. When they cannot all fit, the bottom wins and
 * the first ones close up at the top.
 */
export function spread(want: readonly number[], wanted: number, lo: number, hi: number): number[] {
  // where a line apart cannot hold them all, they share the room evenly: close, never on each other
  const gap = want.length > 1 ? Math.min(wanted, (hi - lo) / (want.length - 1)) : wanted;
  const order = want.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  const ys = order.map((o) => o.y);
  let prev = lo - gap;
  ys.forEach((y, k) => (prev = ys[k] = Math.max(y, prev + gap)));
  let next = hi + gap;
  for (let k = ys.length - 1; k >= 0; k--) next = ys[k] = Math.min(ys[k] ?? hi, next - gap);
  const out = new Array<number>(want.length).fill(lo);
  order.forEach((o, k) => (out[o.i] = Math.max(ys[k] ?? lo, lo)));
  return out;
}
