/**
 * What every Pixi app in the game starts with, beside its own size and look.
 *
 * Pixi's accessibility layer is turned off. No sprite in the game is `accessible`: every control a keyboard or a screen
 * reader reaches is a DOM button over the scene, so the layer had nothing to offer. And it threw: Pixi 8.10 listens for
 * Tab on the window, binds its handler anew each time it switches on, and on destroy removes only the last binding. A
 * scene that had switched it on once (one Tab while it lived) and was then destroyed left a listener behind, and the
 * next Tab read the destroyed renderer: "Cannot read properties of null (reading 'view')". From F7 the room is started
 * while the egg cracks and that app can be destroyed while the player tabs through the egg screen, so the keyboard
 * journey hit it on every run (CI 47494341573, keyboard.spec.ts).
 */
export const PIXI_BASE = {
  accessibilityOptions: { activateOnTab: false, enabledByDefault: false },
} as const;
