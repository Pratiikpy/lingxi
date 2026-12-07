/**
 * HB4-4, CI-3: the page keeps its scrollbar's room only while it scrolls. A sheet locks the page behind it (R69,
 * `html:has(.sheet) { overflow: hidden }`), and a desktop browser then takes away a scrollbar the page had: the whole
 * home moved 16 px sideways as a sheet opened and back as it closed. Keeping the room (`scrollbar-gutter: stable`) on
 * every page, scrolling or not, cost a page that does not scroll the same 16 px for nothing: in a narrow desktop window
 * the room drew a size smaller and its left and right lanes slid into view. So the room is kept (play.css,
 * `html.scrolls`) while the page is taller than its window, which is exactly when it has a scrollbar to lose.
 */

/** The class on the page's root while the page is taller than its window. */
export const SCROLLS = "scrolls";

/** Whether a page whose root is this tall and whose window is this tall has a scrollbar to keep. */
export const scrollsBy = (root: { scrollHeight: number; clientHeight: number }): boolean =>
  root.scrollHeight > root.clientHeight;

/**
 * Keeps `html.scrolls` true to the page from now on, and returns how to stop. The page is measured only when the
 * browser reports a size changed (a ResizeObserver reports each box it starts watching once, after the first layout),
 * so this adds no layout of its own to the page's first frames.
 */
export function keepScrollbarRoom(doc: Document = document): () => void {
  const root = doc.documentElement;
  if (typeof ResizeObserver === "undefined" || !doc.body) return () => undefined;
  const observer = new ResizeObserver(() => {
    const scrolls = scrollsBy(root);
    if (root.classList.contains(SCROLLS) !== scrolls) root.classList.toggle(SCROLLS, scrolls);
  });
  // the root's own box grows with the page; the body's is watched too, as a page's content can outgrow its root
  observer.observe(root);
  observer.observe(doc.body);
  return () => {
    observer.disconnect();
    root.classList.remove(SCROLLS);
  };
}
