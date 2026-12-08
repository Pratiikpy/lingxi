/**
 * A15: the room's notices in one lane. The quest toast, a badge, the pet's own line and the rules mark used to place
 * themselves, each at its own height, and on a phone they piled on each other and on the room's buttons. Here they
 * take one place, in that order of weight, one at a time (H5), under the room's top row and clear of the pet's "!" corner, wherever the room
 * is on the page; above sheets, as the quest and badge toasts always were. Where the lane goes is measured from the
 * room as it is laid out and written straight to the lane's style, so a resize never re-renders the game.
 *
 * A67: while a sheet is open a notice never covers its title or its close button. P7d: nor any of its controls, so
 * the lane sits in the room left above the sheet (only its scrim is there), its lowest notice just over the sheet's top
 * edge and centred on it; a notice raised by an action in the sheet stays in view. Only a sheet that leaves no room
 * above it (a very short window) puts the lane under its header, as A67 did. The sheet is read from its layout
 * (offsets, which leave out the slide it opens with), so the lane goes where the sheet will settle, and it follows
 * sheets opening, closing and changing height.
 */

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { afterPaint } from "./afterPaint";
import { layerChanged } from "./layerChanges";
import "./notice-lane.css";

/** Room for the pet's "!" (and the circuit button above it) at the room's right edge: the 44 px column 10 px in, and a
 * gap. */
const CORNER = 60;
/** Space between the room's top row and the first notice, and at the room's left edge. */
const GAP = 8;
/** The room a notice needs above a sheet: the tallest notice (a two-line badge or quest toast) and a gap each side. */
const ABOVE_SHEET = 72;

export function NoticeLane({ children }: { children: ReactNode }) {
  const lane = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = lane.current;
    if (!el) return;
    const place = () => {
      // R35: a dialog over the room (a quest's lines, a gift, a proposal) has the screen: the lane goes under its dim, so
      // no notice lies over the dialog's words (in landscape the pet's line covered a quest's title)
      el.toggleAttribute("data-under-dialog", !!document.querySelector(".fam-modal"));
      // an open sheet, the newest on top: notices go above it, or under its header when it leaves no room above
      // HB9-2: not one sliding out after its close: the lane leaves it with the press, never half a second later
      const sheets = document.querySelectorAll<HTMLElement>(".sheet:not([data-closing])");
      const sheet = sheets[sheets.length - 1];
      const head = sheet?.querySelector<HTMLElement>(".shead");
      if (sheet && head) {
        sized.observe(sheet);
        el.style.setProperty("--lane-left", `${Math.round(sheet.offsetLeft + GAP)}px`);
        el.style.setProperty("--lane-width", `${Math.max(0, Math.round(sheet.offsetWidth - 2 * GAP))}px`);
        // everything above the sheet is under its scrim, so the room there runs from the screen's top, below a notch
        if (sheet.offsetTop - notch.offsetHeight >= ABOVE_SHEET) {
          // above the sheet, ending just over its top edge: notices stack upward from there
          el.dataset.place = "above-sheet";
          el.style.setProperty("--lane-top", "auto");
          el.style.setProperty("--lane-bottom", `${Math.round(innerHeight - sheet.offsetTop + GAP)}px`);
          return;
        }
        const top = sheet.offsetTop + sheet.clientTop + head.offsetTop + head.offsetHeight + GAP;
        // R24: on the sheet itself, which a lasting note (offline) must not sit on (notice-lane.css)
        el.dataset.place = "in-sheet";
        el.style.setProperty("--lane-bottom", "auto");
        el.style.setProperty("--lane-top", `${Math.round(top)}px`);
        return;
      }
      const room = document.querySelector<HTMLElement>(".stage");
      if (!room) return;
      const r = room.getBoundingClientRect();
      const row = room.querySelector<HTMLElement>(".room-pill")?.getBoundingClientRect();
      // R35: while the Decorate bar holds the top of the room, the notices go under the bar, not over its words
      const bar = room.querySelector<HTMLElement>(".decor-bar")?.getBoundingClientRect();
      // under the top row when it shows (one line on a phone since R21), else at the room's top
      const top = Math.max(r.top, row && row.height > 0 ? row.bottom : r.top, bar ? bar.bottom : r.top) + GAP;
      el.dataset.place = "room";
      el.style.setProperty("--lane-bottom", "auto");
      el.style.setProperty("--lane-top", `${Math.round(top)}px`);
      el.style.setProperty("--lane-left", `${Math.round(r.left + GAP)}px`);
      el.style.setProperty("--lane-width", `${Math.max(0, Math.round(r.width - GAP - CORNER))}px`);
    };
    // the phone's notch, as CSS knows it: a hidden probe as tall as the top safe-area inset
    const notch = document.createElement("div");
    notch.className = "notice-lane-notch";
    notch.setAttribute("aria-hidden", "true");
    document.body.append(notch);
    // a sheet growing or shrinking moves its header
    const sized = new ResizeObserver(() => place());
    place();
    const watch = new ResizeObserver(place);
    // sheets open and close anywhere in the page: placed again on the next frame after any change to the tree
    let queued = 0;
    // HB9-2: a sheet's closing, as soon as the Close press's own frame is painted (HB9-5: not inside it, where the
    // measuring made the press answer later)
    const closing = afterPaint(place);
    const opened = new MutationObserver((changes) => {
      // HB9-6: only a sheet or dialog opening, closing or sliding out moves the lane, not every change to the page
      if (!layerChanged(changes)) return;
      if (changes.some((c) => c.type === "attributes")) closing.schedule();
      if (queued || !changes.some((c) => c.type === "childList")) return;
      queued = requestAnimationFrame(() => {
        queued = 0;
        place();
      });
    });
    opened.observe(document.body, { childList: true, subtree: true, attributeFilter: ["data-closing"] });
    const room = document.querySelector<HTMLElement>(".stage");
    if (room) watch.observe(room);
    const row = room?.querySelector<HTMLElement>(".room-pill");
    if (row) watch.observe(row);
    addEventListener("resize", place);
    addEventListener("scroll", place, true);
    return () => {
      watch.disconnect();
      sized.disconnect();
      opened.disconnect();
      cancelAnimationFrame(queued);
      closing.cancel();
      notch.remove();
      removeEventListener("resize", place);
      removeEventListener("scroll", place, true);
    };
  }, []);
  return (
    <div ref={lane} className="notice-lane">
      {children}
    </div>
  );
}
