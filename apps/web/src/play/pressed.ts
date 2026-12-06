/**
 * HB3-6: a press answered in the frame after it. Pet School's "Teach this", the built rule's Preview, a level of Pet
 * School, the Mind and Spar tabs and a sheet's close button did their whole work (teaching the pet, saving it, drawing a
 * lesson card or a sheet) inside the click, so nothing on screen changed until it was done: 140 to 330 ms on the
 * frame test's phone, 170 to 440 ms measured alone on a local build at a mid phone's speed (CPU x4). Now the button
 * takes its pressed look at once (`data-pressing`, styled in play.css, and `aria-busy`), the browser draws that, and the
 * work runs straight after.
 */

/** Marks the pressed button, lets the browser draw it, then does `work`. A second press while it waits does nothing. */
export function answerPress(e: { currentTarget: EventTarget | null }, work: () => void): void {
  const el = e.currentTarget instanceof HTMLElement ? e.currentTarget : null;
  if (el?.hasAttribute("data-pressing")) return;
  el?.setAttribute("data-pressing", "");
  el?.setAttribute("aria-busy", "true");
  const run = () => {
    el?.removeAttribute("data-pressing");
    el?.removeAttribute("aria-busy");
    work();
  };
  // the frame that shows the press is drawn first: a frame's start, then the task after it
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => setTimeout(run, 0));
  else setTimeout(run, 0);
}
