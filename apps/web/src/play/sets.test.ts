// @vitest-environment node
/**
 * P6 (the play-test, 2026-11-30): every set the wardrobe names can be worn whole and gives its title. The wardrobe asked
 * for a piece of one theme in all three slots, so Winter walk (a beanie and a flag) and Scholar (glasses and a
 * sunflower), two pieces each, could never give "Snow strider" or "Bookish". A set is now complete when the outfit is
 * wholly that set, one of its pieces in every slot it has; the game's rule (@lingxi/world setOf) and the art's
 * (@lingxi/art completeSet, which the landing's dressed pets use) agree on every outfit.
 */
import { describe, expect, it } from "vitest";
import { SETS, completeSet } from "@lingxi/art";
import { type Outfit, PIECES, WEAR_SLOTS, setOf } from "@lingxi/world";

/** One outfit for a set: its first piece in each slot it has. */
function whole(set: string): Outfit {
  const outfit: Outfit = {};
  for (const [id, p] of Object.entries(PIECES)) if (p.set === set && !outfit[p.slot]) outfit[p.slot] = id;
  return outfit;
}

describe("every set the wardrobe names can be worn whole (P6)", () => {
  it("each set in SETS gives its title from a whole outfit, in the game's rule and the art's", () => {
    for (const set of Object.keys(SETS)) {
      const outfit = whole(set);
      expect(Object.keys(outfit).length, `${set} has pieces`).toBeGreaterThan(0);
      expect(setOf(outfit), set).toBe(set);
      expect(completeSet(outfit), set).toBe(set);
    }
  });

  it("Winter walk and Scholar, two pieces each, give their titles", () => {
    expect(setOf({ head: "beanie", held: "flag" })).toBe("winter");
    expect(setOf({ face: "glasses", held: "sunflower" })).toBe("scholar");
  });

  it("an outfit with a piece of another set, or one piece short, gives no title", () => {
    expect(setOf({ head: "beanie", face: "shades", held: "flag" }), "a royal face with winter").toBeNull();
    expect(setOf({ head: "crown", face: "glasses", held: "sunflower" }), "a crown over scholar").toBeNull();
    expect(setOf({ head: "sunhat", face: "hearts" }), "picnic without its balloon").toBeNull();
    expect(setOf({ head: "beanie" }), "winter without its flag").toBeNull();
    expect(setOf({}), "nothing worn").toBeNull();
  });

  it("the two rules agree on every outfit of one piece per slot", () => {
    const bySlot = WEAR_SLOTS.map((s) => [
      undefined,
      ...Object.entries(PIECES)
        .filter(([, p]) => p.slot === s)
        .map(([id]) => id),
    ]);
    let checked = 0;
    for (const head of bySlot[0]!)
      for (const face of bySlot[1]!)
        for (const held of bySlot[2]!) {
          const outfit: Outfit = { ...(head ? { head } : {}), ...(face ? { face } : {}), ...(held ? { held } : {}) };
          const game = setOf(outfit);
          // the art knows only the sets with a title; the game also names the lane's and the champion's
          expect(completeSet(outfit), JSON.stringify(outfit)).toBe(game && SETS[game] ? game : null);
          checked++;
        }
    expect(checked, "every outfit, each slot empty or one of its pieces").toBe(
      bySlot.reduce((n, s) => n * s.length, 1),
    );
  });
});
