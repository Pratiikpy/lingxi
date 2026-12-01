/**
 * Row M: the miner's lamp is drawn at the level last set, in colours it names, on every egg line, stage and adult form
 * inside the picture; its glow grows with the level (rays at 3, a halo at 4) and its lens brightens.
 */
import { describe, expect, it } from "vitest";
import { FORMS, LINES, drawPet, lampWearable, setLampLevel, wearOverlay, wearableOf, type Line } from "../src/index";

const STAGES = ["baby", "child", "teen", "adult"] as const;

describe("the miner's lamp", () => {
  it("names every colour it uses, at every level", () => {
    for (let l = 0; l <= 4; l++) {
      const w = lampWearable(l);
      for (const row of w.rows)
        for (const ch of row) if (ch !== ".") expect(w.colors[ch], `level ${l} ${ch}`).toBeDefined();
    }
  });

  it("follows the level set: its lens brightens and its glow grows", () => {
    setLampLevel(1);
    const dim = wearableOf("lamp")!;
    setLampLevel(4);
    const bright = wearableOf("lamp")!;
    expect(dim.colors.L).not.toBe(bright.colors.L);
    expect(bright.rows.length).toBeGreaterThan(dim.rows.length);
    expect(lampWearable(3).rows.length).toBe(lampWearable(2).rows.length + 2);
    setLampLevel(1);
  });

  it("sits on every egg line, stage and adult form, inside the picture, at its brightest", () => {
    setLampLevel(4);
    for (const line of Object.keys(LINES) as Line[])
      for (const stage of STAGES)
        for (const form of stage === "adult" ? [undefined, ...FORMS] : [undefined]) {
          const pet = drawPet(line, stage, form ? { form } : {});
          const px = wearOverlay(pet, line, stage, { head: "lamp" }, 0, form);
          expect(px.length, `${line} ${stage} ${form ?? ""}`).toBeGreaterThan(0);
          for (const [x, y] of px)
            expect(x >= 0 && x < pet.w && y >= 0 && y < pet.h, `${line} ${stage} ${form ?? ""} at ${x},${y}`).toBe(
              true,
            );
        }
    setLampLevel(1);
  }, 30_000);
});
