/**
 * What a person looking at a screen at phone size or in dark would call broken, measured in the page as it stands
 * (plan 47 step 4): text cut off by its box, an element running off the side of the screen, two controls drawn over
 * each other, a button the player cannot reach because it sits outside the window and nothing scrolls to it, and the
 * page scrolling sideways. Contrast is axe's (helpers/a11y.ts). Each problem names the element and what was measured,
 * so the picture taken at the same moment shows it.
 */
import type { Page } from "@playwright/test";
import { seriousFindings } from "./a11y";

export interface LayoutProblem {
  kind: "page-scrolls-sideways" | "off-screen" | "cut-off" | "overlap" | "unreachable" | "contrast" | "not-measured";
  what: string;
}

const MEASURE = `(() => {
  const out = [];
  const W = innerWidth, H = innerHeight;
  const desc = (el) => {
    const c = typeof el.className === "string" ? el.className.trim().split(/\\s+/).slice(0, 2).join(".") : "";
    const t = (el.innerText || el.value || "").trim().replace(/\\s+/g, " ").slice(0, 40);
    return el.tagName.toLowerCase() + (c ? "." + c : "") + (t ? ' "' + t + '"' : "");
  };
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) < 0.05) return false;
      if (e.getAttribute && e.getAttribute("aria-hidden") === "true") return false;
    }
    return true;
  };
  /** an ancestor that clips or scrolls along x: what runs past the screen inside it is that box's business */
  const clippedX = (el) => {
    for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
      const o = getComputedStyle(e).overflowX;
      if (o !== "visible") return e;
    }
    return null;
  };
  if (document.documentElement.scrollWidth > W + 1)
    out.push({ kind: "page-scrolls-sideways", what: "page " + document.documentElement.scrollWidth + " px wide in a " + W + " px window" });
  const controls = [...document.querySelectorAll("button, a[href], input, select, textarea, [role=button]")].filter(shown);
  const texts = [...document.querySelectorAll("body *")].filter(
    (el) => el.children.length === 0 && (el.textContent || "").trim().length > 1 && !["SCRIPT", "STYLE", "svg", "path"].includes(el.tagName) && shown(el),
  );
  for (const el of new Set([...controls, ...texts])) {
    const r = el.getBoundingClientRect();
    if ((r.right > W + 1 || r.left < -1) && !clippedX(el))
      out.push({ kind: "off-screen", what: desc(el) + " spans x " + Math.round(r.left) + ".." + Math.round(r.right) + " of " + W });
  }
  for (const el of texts.concat(controls)) {
    const s = getComputedStyle(el);
    const clipsX = s.overflowX !== "visible" || s.textOverflow === "ellipsis";
    const clipsY = s.overflowY !== "visible" || Number(s.webkitLineClamp) > 0;
    if ((clipsX && el.scrollWidth > el.clientWidth + 1) || (clipsY && el.scrollHeight > el.clientHeight + 2 && s.overflowY !== "auto" && s.overflowY !== "scroll"))
      out.push({ kind: "cut-off", what: desc(el) + " shows " + el.clientWidth + "x" + el.clientHeight + " of " + el.scrollWidth + "x" + el.scrollHeight });
  }
  // a sheet, dialog or bar drawn over the page covers what is under it by design: only controls of the same layer can
  // be drawn over each other by mistake
  const LAYER = "[role=dialog], dialog, .sheet, .fam-modal, .party-modal, .founder-confirm, .decor-bar, .tabs, nav";
  const layer = (el) => el.closest(LAYER);
  for (let i = 0; i < controls.length; i++)
    for (let j = i + 1; j < controls.length; j++) {
      const a = controls[i], b = controls[j];
      if (a.contains(b) || b.contains(a)) continue;
      if (layer(a) !== layer(b)) continue;
      const p = a.getBoundingClientRect(), q = b.getBoundingClientRect();
      const w = Math.min(p.right, q.right) - Math.max(p.left, q.left);
      const h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
      if (w > 4 && h > 4) {
        // the one drawn on top at the overlap's centre is the one a tap reaches; overlap is only a fault when it is seen
        const x = Math.max(p.left, q.left) + w / 2, y = Math.max(p.top, q.top) + h / 2;
        const top = document.elementFromPoint(x, y);
        if (top && (a.contains(top) || b.contains(top)))
          out.push({ kind: "overlap", what: desc(a) + " and " + desc(b) + " overlap " + Math.round(w) + "x" + Math.round(h) });
      }
    }
  // a control below or right of the window that no scroll can bring into view
  const scrollable = (el) => {
    for (let e = el.parentElement; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (/(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight) return true;
      if (/(auto|scroll)/.test(s.overflowX) && e.scrollWidth > e.clientWidth) return true;
    }
    return document.scrollingElement.scrollHeight > H;
  };
  for (const el of controls) {
    const r = el.getBoundingClientRect();
    if ((r.top >= H || r.left >= W) && !scrollable(el)) out.push({ kind: "unreachable", what: desc(el) + " at " + Math.round(r.left) + "," + Math.round(r.top) });
  }
  return out;
})()`;

/** Every layout problem on the page as it stands, and axe's contrast findings. */
export async function layoutProblems(page: Page): Promise<LayoutProblem[]> {
  const unmeasured: LayoutProblem[] = [];
  const measured = (await page.evaluate(MEASURE).catch((e: Error) => {
    unmeasured.push({ kind: "not-measured", what: `layout: ${e.message.slice(0, 160)}` });
    return [];
  })) as LayoutProblem[];
  const contrast = await seriousFindings(page).catch((e: Error) => {
    unmeasured.push({ kind: "not-measured", what: `contrast: ${e.message.slice(0, 160)}` });
    return [];
  });
  return [
    ...unmeasured,
    ...measured,
    ...contrast
      .filter((f) => f.id === "color-contrast")
      .map((f) => ({ kind: "contrast" as const, what: f.nodes.slice(0, 6).join(" | ") })),
  ];
}
