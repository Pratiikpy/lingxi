/**
 * the keyboard's place kept across a first visit's handover. A first visit draws the hatch screen on its own, and
 * once the rest of the game has loaded the page hands over to the full game, which draws the same screen again
 * (FirstVisit.tsx). That swap replaced every control, so a keyboard or screen-reader player lost their place mid-way
 * (the focus fell to the page) and a key pressed just then did nothing. Where the focus was is noted before the swap,
 * and the full game's hatch screen puts it back on the same control once it is drawn, the caret too in the name box.
 */

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/** A control, told apart from the others the way the same screen drawn again will draw it. */
interface Place {
  index: number;
  tag: string;
  cls: string;
  text: string;
  start: number | null;
  end: number | null;
}

let kept: Place | null = null;

const focusables = (root: Element): HTMLElement[] => Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE));
const textOf = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
const sameControl = (el: HTMLElement, p: Place) =>
  el.tagName === p.tag && el.className === p.cls && textOf(el) === p.text;

/** Where `at` is among `root`'s controls, told apart as the same screen drawn again will draw it; null when not one. */
function placeOf(root: Element, at: HTMLElement): Place | null {
  const index = focusables(root).indexOf(at);
  if (index < 0) return null;
  const input = at instanceof HTMLInputElement ? at : null;
  return {
    index,
    tag: at.tagName,
    cls: at.className,
    text: textOf(at),
    start: input?.selectionStart ?? null,
    end: input?.selectionEnd ?? null,
  };
}

/** Notes where the focus is inside `root` (the hatch screen), to be put back once the full game has drawn it again. */
export function keepFocus(root: Element | null): void {
  kept = null;
  const at = document.activeElement;
  if (!root || !(at instanceof HTMLElement) || !root.contains(at)) return;
  kept = placeOf(root, at);
}

/** The controls a press of Space acts on, and a pointer's press: where a press that a swap splits is finished. */
const PRESSABLE =
  'button, [role="switch"], [role="radio"], [role="checkbox"], input[type="checkbox"], input[type="radio"]';
const HATCH = ".hatch";

/** how long after the watcher finishes a press a click of the browser's own on that control is taken as the same. */
export const ECHO_MS = 600;
/** how long the watching goes on once the full game is on screen: a press begun before the swap ends within it. */
export const HANDOVER_SETTLE_MS = 2_000;

/**
 * a press the handover splits, still landing. A button acts on Space when the key comes up, on the element that got
 * it down, and a mouse's click needs its down and up on one element. The swap lands whenever React commits it, which
 * may be between the two (CI's keyboard spec, 52bd4a7: Space on an instinct switch did nothing): the down
 * reaches the old screen's control, the up the new screen's same control, and neither acts. While this watches, such a
 * press is finished on the new control, once; a press the swap did not split is left to the browser. And the focus is
 * noted as it moves on a hatch screen, so the screen drawn next puts it back where the player last was, however late its
 * swap lands.
 *
 * a touch is left to the browser, which clicks the control under the finger when a tap ends wherever it began, so
 * finishing it too made a split tap act twice (a switch flipped back on 3 of 3 slowed first
 * visits); and a click of the browser's own on a control the watcher has just clicked is let go, whatever made it. The
 * page watches from its start until the full game has been on screen for HANDOVER_SETTLE_MS (main.tsx); stopping
 * forgets the place, so a hatch screen drawn later (a second egg) takes no focus from an old one.
 */
export function watchHandover(doc: Document = document): () => void {
  let press: { el: HTMLElement; place: Place } | null = null;
  let finished: { el: HTMLElement; at: number } | null = null;
  const control = (t: EventTarget | null): HTMLElement | null =>
    t instanceof Element ? t.closest<HTMLElement>(PRESSABLE) : null;
  const begin = (t: EventTarget | null) => {
    const el = control(t);
    const root = el?.closest(HATCH);
    const place = el && root ? placeOf(root, el) : null;
    press = el && place ? { el, place } : null;
  };
  const end = (t: EventTarget | null) => {
    const p = press;
    press = null;
    // not split: the browser acts on it as ever
    if (!p || p.el.isConnected) return;
    const el = control(t);
    if (!el?.closest(HATCH) || !sameControl(el, p.place)) return;
    el.click();
    // noted after its own click, so the next click on it within ECHO_MS is the browser's echo of the same press
    finished = { el, at: Date.now() };
  };
  // the press is finished once; a click of the browser's own that follows on the same control is not a second one
  const onClick = (e: MouseEvent) => {
    const f = finished;
    if (!f) return;
    finished = null;
    if (Date.now() - f.at > ECHO_MS || control(e.target) !== f.el) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const onFocus = (e: FocusEvent) => {
    const at = e.target;
    const root = at instanceof HTMLElement ? at.closest(HATCH) : null;
    if (root && at instanceof HTMLElement) kept = placeOf(root, at) ?? kept;
  };
  // the caret and what is selected move after the focus arrived: followed as the player types and selects
  const onCaret = () => {
    const at = doc.activeElement;
    if (kept && at instanceof HTMLInputElement && at.closest(HATCH))
      kept = { ...kept, start: at.selectionStart, end: at.selectionEnd };
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === " " && !e.repeat) begin(e.target);
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === " ") end(e.target);
  };
  // a mouse's or a pen's press; a touch is the browser's to finish
  const onPointerDown = (e: PointerEvent) => {
    if (e.button === 0 && e.pointerType !== "touch") begin(e.target);
  };
  const onPointerUp = (e: PointerEvent) => {
    if (e.button === 0 && e.pointerType !== "touch") end(e.target);
  };
  doc.addEventListener("focusin", onFocus, true);
  doc.addEventListener("input", onCaret, true);
  doc.addEventListener("selectionchange", onCaret, true);
  doc.addEventListener("keydown", onKeyDown, true);
  doc.addEventListener("keyup", onKeyUp, true);
  doc.addEventListener("pointerdown", onPointerDown, true);
  doc.addEventListener("pointerup", onPointerUp, true);
  doc.addEventListener("click", onClick, true);
  return () => {
    doc.removeEventListener("focusin", onFocus, true);
    doc.removeEventListener("input", onCaret, true);
    doc.removeEventListener("selectionchange", onCaret, true);
    doc.removeEventListener("keydown", onKeyDown, true);
    doc.removeEventListener("keyup", onKeyUp, true);
    doc.removeEventListener("pointerdown", onPointerDown, true);
    doc.removeEventListener("pointerup", onPointerUp, true);
    doc.removeEventListener("click", onClick, true);
    kept = null;
  };
}

/**
 * Puts a kept focus back on the same control of `root`, once: the control at the same place if it is the same kind
 * with the same words, else the first such control; nothing when none was kept or none matches. Says whether it did.
 */
export function restoreFocus(root: Element | null): boolean {
  const p = kept;
  kept = null;
  if (!p || !root) return false;
  // only a focus the swap took away is put back; one the player already has somewhere is left where it is
  const at0 = document.activeElement;
  if (at0 instanceof HTMLElement && at0 !== document.body && at0.isConnected) return false;
  const all = focusables(root);
  const at = all[p.index];
  const el = at && sameControl(at, p) ? at : all.find((e) => sameControl(e, p));
  if (!el) return false;
  el.focus({ preventScroll: true });
  if (el instanceof HTMLInputElement && p.start !== null) el.setSelectionRange(p.start, p.end ?? p.start);
  return document.activeElement === el;
}

/** Tests only: whether a place is kept. */
export const focusKept = (): boolean => kept !== null;
