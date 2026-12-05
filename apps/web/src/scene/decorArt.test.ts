/** Plan 47 A4, A5: every home piece the passes and keepsakes give is drawn, and held on X Layer. */
import { describe, expect, it } from "vitest";
import { SEASON_DECOR, SEASON_WEARABLES } from "@lingxi/art";
import { DECOR_BY_ID, PASS_DECOR, PASS_PIECES } from "@lingxi/world";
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
  it("draws exactly the passes' pieces the world registers, none named like a game piece", () => {
    const season = Object.keys(PASS_DECOR).filter((id) => !id.startsWith("frame-"));
    expect(season.sort()).toEqual(SEASON_DECOR.map((d) => d.id).sort());
    expect(
      Object.keys(PASS_PIECES)
        .filter((id) => id !== "longevity-lock")
        .sort(),
    ).toEqual(SEASON_WEARABLES.map((w) => w.id).sort());
    const en = new Set(Object.values(DECOR_BY_ID).map((d) => d.name.en.toLowerCase()));
    const zh = new Set(Object.values(DECOR_BY_ID).map((d) => d.name.zh));
    for (const d of SEASON_DECOR) {
      expect(en.has(d.name.en.toLowerCase()), d.name.en).toBe(false);
      expect(zh.has(d.name.zh), d.name.zh).toBe(false);
    }
  });
  it("draws the game's own pieces as the world defines them", () => {
    for (const [id, d] of Object.entries(DECOR_BY_ID)) {
      expect(decorArt(id)?.rows, id).toBe(d.rows);
      expect(decorArt(id)?.chain, id).toBe(!!d.chain);
    }
    expect(decorArt("nothing")).toBeNull();
  });
});
