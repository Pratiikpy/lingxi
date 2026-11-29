/**
 * R101: the pet's name in the room's header, sized so no word of it is cut while a smaller size would hold it.
 *
 * On a phone the name shares one line with the daily marks and three round buttons, so its box is narrow (about 56 px
 * at 390). R75 let a name too long for one line take two, breaking anywhere, which put "Piggy Jay" on two lines as meant
 * but also cut one-word names, "Numibo" drawn "Numib" over "o". Now the name steps down from its own size (the
 * stylesheet's: 18 px on a phone, 20 on a desktop) to a floor until its longest word fits on a line; between words it
 * still wraps, up to two lines; and only a word too long even at the floor breaks, as before.
 */

/** The smallest the name is drawn at: a heading still read at a glance. */
export const NAME_MIN_PX = 14;

/** The largest whole size from `base` down to `min` at which `fits(size)` holds; `min` when none does. */
export function fittedSize(base: number, min: number, fits: (size: number) => boolean): number {
  for (let size = Math.floor(base); size > min; size--) if (fits(size)) return size;
  return min;
}

/**
 * Sizes `el` (the header's name) by the browser's own layout: while words may not break, a word wider than the box
 * makes it wider than its width (scrollWidth over clientWidth). The stylesheet's size is used when that fits.
 */
export function fitName(el: HTMLElement, min = NAME_MIN_PX): void {
  el.style.fontSize = "";
  const base = parseFloat(getComputedStyle(el).fontSize);
  if (!Number.isFinite(base) || el.clientWidth === 0) return;
  el.style.overflowWrap = "normal";
  const size = fittedSize(base, min, (s) => {
    el.style.fontSize = `${s}px`;
    return el.scrollWidth <= el.clientWidth;
  });
  el.style.fontSize = size >= base ? "" : `${size}px`;
  el.style.overflowWrap = "";
}
