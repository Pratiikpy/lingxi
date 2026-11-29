// @vitest-environment node
/**
 * The hero's pet and cat keep to clear ground (Prateek, 2026-11-29): on a 1024 by 768 laptop the pet stood behind "See
 * how it thinks", and on a wide and short screen behind the time-of-day switch. clearSpans takes out of the band every
 * word or button that overlaps the figure's height, widened by half the figure and a gap; the scene and the still then
 * place the figure on the clear point nearest where it would have stood.
 */
import { describe, expect, it } from "vitest";
import { CLEAR_GAP, clearSpans, nearestClear, spanOf } from "./heroArt";

// a 1024 px band at scale 5 (584 px tall), so 205 room pixels across; the adult pet 30 room pixels wide and 32 tall,
// its feet on the ground line (7 room px up) and its hop 7 more
const SPAN = 205;
const SCALE = 5;
const PET = { top: 584 - (7 + 32 + 7) * 5, feet: 584 - 7 * 5, half: 15 };
const PAD = PET.half + CLEAR_GAP;
const EDGE = PET.half;

describe("where across the band the pet may stand", () => {
  it("is the whole band, the pet whole on screen, when nothing overlaps its height", () => {
    const over = [
      { left: 200, right: 820, top: 100, bottom: 300 }, // the headline, above the pet
      { left: 0, right: 1024, top: 0, bottom: 77 }, // the header
    ];
    expect(clearSpans(SPAN, SCALE, PET, over)).toEqual([[EDGE, SPAN - EDGE]]);
  });

  it("leaves out the buttons, widened by half the pet and a gap, when they overlap its height", () => {
    const spans = clearSpans(SPAN, SCALE, PET, [{ left: 340, right: 684, top: 445, bottom: 495 }]);
    expect(spans).toEqual([
      [EDGE, 340 / SCALE - PAD],
      [684 / SCALE + PAD, SPAN - EDGE],
    ]);
  });

  it("puts the pet that would have stood behind the buttons on the clear ground beside them", () => {
    const spans = clearSpans(SPAN, SCALE, PET, [{ left: 340, right: 684, top: 445, bottom: 495 }]);
    // PET_AT puts it at 0.68 of the band: 139 room px, its left half over the buttons' right edge (136.8)
    const x = nearestClear(Math.round(SPAN * 0.68), spans);
    expect(x).toBeCloseTo(684 / SCALE + PAD);
    expect((x - PET.half) * SCALE, "its left edge, in CSS px, clears the buttons").toBeGreaterThan(684);
    expect(nearestClear(170, spans), "a clear spot is kept as it is").toBe(170);
    expect(spanOf(100, spans), "behind the buttons is no stretch").toBeUndefined();
    expect(spanOf(170, spans)).toEqual(spans[1]);
  });

  it("joins things that overlap, and ignores what is wholly above the pet or wholly below its feet", () => {
    const spans = clearSpans(SPAN, SCALE, PET, [
      { left: 340, right: 520, top: 445, bottom: 495 }, // "Hatch an egg"
      { left: 500, right: 684, top: 445, bottom: 495 }, // "See how it thinks", touching it
      { left: 760, right: 1008, top: 560, bottom: 584 }, // below its feet
    ]);
    expect(spans).toEqual([
      [EDGE, 340 / SCALE - PAD],
      [684 / SCALE + PAD, SPAN - EDGE],
    ]);
  });

  it("finds no clear ground when the band is covered, and leaves the figure where it was", () => {
    const spans = clearSpans(SPAN, SCALE, PET, [{ left: 0, right: 1024, top: 0, bottom: 584 }]);
    expect(spans).toEqual([]);
    expect(nearestClear(139, spans)).toBe(139);
  });
});

describe("a figure is measured by what is drawn of it", () => {
  it("the adult pet: its drawn pixels, not its 48 px canvas", async () => {
    const { drawPet } = await import("@lingxi/art");
    const { figureOn } = await import("./heroArt");
    const art = drawPet("gentle", "adult", { expression: "neutral" });
    const f = figureOn(584, 5, 7, art);
    expect(f.feet).toBe(584 - 35);
    expect(f.half, "half its drawn width, from the sprite's centre").toBeLessThan(art.w / 2);
    expect(f.feet - f.top, "its drawn height").toBeLessThan(art.h * 5);
  });
});
