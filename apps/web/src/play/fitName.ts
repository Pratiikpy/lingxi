/**
 * R101, R104: the pet's name in the room's header, sized so it is never cut while a smaller size would hold it.
 *
 * On a phone the name shares one line with the daily marks and three round buttons, so its box is narrow (about 56 px
 * at 390), and it may take two lines. R75 let a long name take two lines, breaking anywhere, which also cut one-word
 * names ("Numibo" drawn "Numib" over "o"); R101 stepped the size down until the longest word fit, but asked only about
 * width, so a name needing three lines was still cut ("Ana Bo Cy Di" at 360), a Chinese name never shrank (it breaks
 * between any two characters, so it is never too wide), and a cut name's hidden third line showed its top over the day
 * line (the name's 4 px of padding, which keeps its letters' tails, is where that line begins).
 *
 * Now the name steps down from its own size (the stylesheet's: 18 px on a phone, 20 on a desktop) until it fits in its
 * two lines without a word cut, as small as WHOLE_MIN_PX (P7); when no size keeps its words whole, it is drawn at the
 * floor and words may break; and only a name too long for two lines even
 * then is shortened, with "…", to what two lines hold, its whole name given to screen readers on the heading. There is
 * never a third line, so nothing of one shows.
 */

/** The smallest the name is drawn at: a heading still read at a glance. */
export const NAME_MIN_PX = 14;
/**
 * P7: how small a name may go to stay whole before a word is broken. A one-word name of nine or ten letters needs
 * 10 to 11 px in a phone's 56 px box; broken at 14 px it read "Mom" over "o". Below this a word is broken as before.
 */
export const WHOLE_MIN_PX = 11;
const ELLIPSIS = "…";

/** The largest whole size from `base` down to `min` at which `fits(size)` holds; `min` when none does. */
export function fittedSize(base: number, min: number, fits: (size: number) => boolean): number {
  for (let size = Math.floor(base); size > min; size--) if (fits(size)) return size;
  return min;
}

/** The name's characters as a reader sees them (an emoji or a joined sign is one), to shorten it between them. */
export function characters(text: string): string[] {
  const Seg = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  return Seg
    ? [...new Seg(undefined, { granularity: "grapheme" }).segment(text)].map((s) => s.segment)
    : Array.from(text);
}

/** The most characters of `chars` that `fits` (with "…" after them), by halving; 0 when not even one does. */
export function longestFitting(chars: readonly string[], fits: (shown: string) => boolean): number {
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(chars.slice(0, mid).join("") + ELLIPSIS)) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * Sizes, and if it must shortens, the header's name `el` (its one text node, as Named draws it) by the browser's own
 * layout: with words kept whole, a word wider than the box makes the text wider than it (scrollWidth), and text
 * needing more lines than the box shows is taller than it (scrollHeight). `heading` carries the whole name for screen
 * readers while what is drawn is shortened.
 */
export function fitName(el: HTMLElement, heading: HTMLElement | null, min = NAME_MIN_PX): void {
  const node = el.firstChild instanceof Text && el.childNodes.length === 1 ? el.firstChild : null;
  if (!node) return;
  // the whole name: the one kept when it was shortened, unless the game has drawn a new name since
  if (el.dataset.short === undefined || node.nodeValue !== el.dataset.short) el.dataset.full = node.nodeValue ?? "";
  const full = el.dataset.full ?? "";
  node.nodeValue = full;
  delete el.dataset.short;
  heading?.removeAttribute("aria-label");
  el.style.fontSize = "";
  const base = parseFloat(getComputedStyle(el).fontSize);
  if (!Number.isFinite(base) || el.clientWidth === 0) return;
  const fitsBox = () => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1;
  // whole words need a pixel to spare: scrollWidth is rounded, and a word that only rounds into the box overflows it
  const fitsWhole = () => el.scrollWidth < el.clientWidth && el.scrollHeight <= el.clientHeight + 1;
  // words whole while the size steps down: to the heading's floor, and further, to WHOLE_MIN_PX, before any word
  // is broken (P7)
  el.style.overflowWrap = "normal";
  const fitsAt = (s: number) => {
    el.style.fontSize = `${s}px`;
    return fitsWhole();
  };
  const whole = Math.min(min, WHOLE_MIN_PX);
  const wholeSize = fittedSize(base, whole, fitsAt);
  if (fitsAt(wholeSize)) {
    // kept whole: words stay unbroken, so a width that rounded into the box can never be broken by the stylesheet's
    // own wrapping (seen at 390 px: "Momobalo" over "n")
    el.style.fontSize = wholeSize >= base ? "" : `${wholeSize}px`;
    return;
  }
  // no size keeps every word whole: the heading's own floor, where a word may break
  const size = min;
  el.style.fontSize = size >= base ? "" : `${size}px`;
  // at the floor a word may break; and a name two lines cannot hold even so is shortened to what they hold
  el.style.overflowWrap = "";
  if (fitsBox()) return;
  const chars = characters(full);
  const keep = longestFitting(chars, (shown) => {
    node.nodeValue = shown;
    return fitsBox();
  });
  const shown = chars.slice(0, Math.max(1, keep)).join("") + ELLIPSIS;
  node.nodeValue = shown;
  el.dataset.short = shown;
  heading?.setAttribute("aria-label", full);
}
