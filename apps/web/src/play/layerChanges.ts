/**
 * HB9-6: the notice lane and the hint ring watch the whole page for a sheet or dialog that opens, closes or starts
 * sliding out. Every other change to the page (a clock's digits, a meter, a line of the pet's words) used to make each
 * of them measure the page again in the next frame, two forced layouts in every frame the game drew anything, which
 * kept the main thread busy and made presses wait 35-50 ms before they were even handled (CI, plan 47's 100 ms).
 * Only a change that adds or removes one of these layers, or marks one as closing, is worth a look.
 */

/** The layers that cover the room: a sheet, a dialog over the room, a conversation. */
export const LAYERS = ".sheet, .fam-modal, .talk";

/** Whether this element is a layer, or holds one. */
function holdsLayer(node: Node, selector: string): boolean {
  if (!(node instanceof Element)) return false;
  return node.matches(selector) || node.querySelector(selector) !== null;
}

/** Whether any of these changes opened, removed or began closing a layer. */
export function layerChanged(changes: readonly MutationRecord[], selector: string = LAYERS): boolean {
  return changes.some(
    (c) =>
      (c.type === "attributes" && c.target instanceof Element && c.target.matches(selector)) ||
      Array.from(c.addedNodes).some((n) => holdsLayer(n, selector)) ||
      Array.from(c.removedNodes).some((n) => holdsLayer(n, selector)),
  );
}
