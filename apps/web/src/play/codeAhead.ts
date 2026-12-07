/**
 * CI-1: code fetched ahead of the moment it runs. play.html's first visit used to run code as soon as it arrived: the
 * room a first pet hatches into (Pixi, the scene and the world's sheet) as the egg screen was drawn, and the whole game
 * in one go behind it, each a long task on a slow phone, and the page sat at Lighthouse's floor (CI-1 in
 * qa/play/FINDINGS.md). The build writes each group's files into the page as JSON (vite.config.ts, `ahead` and `saved`);
 * here they are fetched with `modulepreload`, which fetches and parses a module but never runs it, so the code is in hand
 * when it is wanted and is run then, in steps of its own:
 *
 * - `room`: the room's code and the home's pictures, fetched as the egg screen is drawn (where the import used to start)
 *   and run at the player's first press (Hatch.tsx);
 * - `game`: the rest of the game, fetched at once when the game starts to load and run in steps (gameParts.ts).
 *
 * A page without a list (the dev server, a test) fetches nothing ahead: each import fetches its own code, as before.
 */

export type AheadGroup = "room" | "game";

/** The id of the JSON the build writes for a group: `{ code: string[], pictures: string[] }`, paths from the page. */
export const aheadId = (group: AheadGroup): string => `lingxi-${group}-ahead`;

interface Ahead {
  code: string[];
  pictures: string[];
}

const fetched = new Set<AheadGroup>();

/** Fetches a group's code (and pictures) without running anything, once per page. */
export function fetchAhead(group: AheadGroup, page?: Document): void {
  const doc = page ?? (typeof document === "undefined" ? null : document);
  if (!doc || fetched.has(group)) return;
  fetched.add(group);
  const text = doc.getElementById(aheadId(group))?.textContent;
  if (!text) return;
  let ahead: Ahead;
  try {
    ahead = JSON.parse(text) as Ahead;
  } catch {
    // the code then loads when it is imported, as on a page without the list
    return;
  }
  const have = new Set(Array.from(doc.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"]'), (l) => l.href));
  for (const file of ahead.code ?? []) {
    const href = new URL(file, doc.baseURI).href;
    if (have.has(href)) continue;
    have.add(href);
    // as Vite's own loader writes them, so its import later finds each one already here and adds none of its own
    const link = doc.createElement("link");
    link.rel = "modulepreload";
    link.crossOrigin = "";
    link.href = href;
    doc.head.appendChild(link);
  }
  for (const src of ahead.pictures ?? []) {
    const img = new Image();
    img.src = src;
  }
}

/** Test hook: lets a test page fetch a group ahead again. */
export function forgetAhead(): void {
  fetched.clear();
}
