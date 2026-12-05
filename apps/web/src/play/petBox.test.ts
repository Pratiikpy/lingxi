/** HB1-6: the pet's button covers the drawn pet at its own stage, not a grown pet's height above a baby. */
import { describe, expect, it } from "vitest";
import { HEAD, PET_FEET } from "../scene/floor";
import { petBox } from "./PetButton";

const o = { x: 0, y: 0, scale: 3 };

describe("the pet's button (HB1-6)", () => {
  it("reaches only a little above the drawn head at every stage", () => {
    for (const stage of ["baby", "child", "teen", "adult"] as const) {
      const b = petBox(o, stage);
      const headTop = (PET_FEET - HEAD[stage]) * o.scale;
      // the button's top sits within 4 room pixels above the head
      expect(headTop - b.top).toBeGreaterThanOrEqual(0);
      expect(headTop - b.top).toBeLessThanOrEqual(4 * o.scale);
      // and its bottom at the feet
      expect(b.top + b.height).toBeGreaterThanOrEqual(PET_FEET * o.scale);
    }
  });
  it("is smaller for a baby than for a grown pet", () => {
    expect(petBox(o, "baby").height).toBeLessThan(petBox(o, "adult").height);
    expect(petBox(o, "baby").height).toBeLessThan(25 * o.scale);
  });
});
