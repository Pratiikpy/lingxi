/** Plan 47 A4, A5: every home piece the passes and keepsakes give is drawn, and held on X Layer. */
import { describe, expect, it } from "vitest";
import { DECOR_BY_ID, PASS_DECOR } from "@lingxi/world";
import { decorArt } from "./decorArt";

describe("decorArt", () => {
  it("draws every pass piece and frame the world places, each marked as held on chain", () => {
    for (const id of Object.keys(PASS_DECOR)) {
      const art = decorArt(id);
      expect(art, id).not.toBeNull();
      expect(art!.chain, id).toBe(true);
      expect(art!.name.zh.length, id).toBeGreaterThan(0);
    }
    expect(decorArt("frame-100")?.frame?.day).toBe(100);
  });
  it("draws the game's own pieces as the world defines them", () => {
    for (const [id, d] of Object.entries(DECOR_BY_ID)) {
      expect(decorArt(id)?.rows, id).toBe(d.rows);
      expect(decorArt(id)?.chain, id).toBe(!!d.chain);
    }
    expect(decorArt("nothing")).toBeNull();
  });
});
