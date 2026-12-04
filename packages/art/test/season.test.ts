import { describe, expect, it } from "vitest";
import {
  BUILDER_WEARABLES,
  FORMS,
  LINES,
  SEASON_DECOR,
  SEASON_SETS,
  SEASON_WEARABLES,
  SETS,
  SLOTS,
  WEARABLES,
  drawPet,
  seasonPieces,
  wearOverlay,
  type Line,
} from "../src/index";

const STAGES = ["baby", "child", "teen", "adult"] as const;
const HEX = /^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/;

describe("season pass wearables", () => {
  it("are six, three to a set, one in every slot, each set with its title", () => {
    expect(SEASON_WEARABLES).toHaveLength(6);
    for (const set of ["blossom-watcher", "lantern-bearer"]) {
      const pieces = SEASON_WEARABLES.filter((w) => w.set === set);
      expect(pieces.map((w) => w.slot).sort(), set).toEqual([...SLOTS].sort());
    }
    expect(SEASON_SETS["blossom-watcher"]?.title).toEqual({ en: "Blossom watcher", zh: "赏花人" });
    expect(SEASON_SETS["lantern-bearer"]?.title).toEqual({ en: "Lantern bearer", zh: "提灯人" });
  });

  it("collide with no existing piece or set, by id or by name in either language", () => {
    const others = [...WEARABLES, ...BUILDER_WEARABLES];
    const ids = new Set(others.map((w) => w.id));
    const en = new Set(others.map((w) => w.name.en.toLowerCase()));
    const zh = new Set(others.map((w) => w.name.zh));
    for (const w of SEASON_WEARABLES) {
      expect(ids.has(w.id), w.id).toBe(false);
      expect(en.has(w.name.en.toLowerCase()), w.name.en).toBe(false);
      expect(zh.has(w.name.zh), w.name.zh).toBe(false);
    }
    for (const set of Object.keys(SEASON_SETS)) expect(SETS[set], set).toBeUndefined();
    expect(new Set(SEASON_WEARABLES.map((w) => w.id)).size).toBe(SEASON_WEARABLES.length);
  });

  it("use only colours they name, valid ones, and a face piece has a small drawing too", () => {
    for (const w of SEASON_WEARABLES) {
      for (const rows of [w.rows, w.rowsSmall ?? []])
        for (const row of rows)
          for (const ch of row) if (ch !== ".") expect(w.colors[ch], `${w.id} colour ${ch}`).toBeDefined();
      for (const hex of Object.values(w.colors)) expect(hex, w.id).toMatch(HEX);
      if (w.slot === "face") expect(w.rowsSmall, w.id).toBeDefined();
      expect(w.name.en.length * w.name.zh.length, w.id).toBeGreaterThan(0);
    }
  });

  it("sit on every egg line, stage and adult form, inside the picture (whatever its colours: dawn ones too)", () => {
    const pieces = seasonPieces();
    for (const w of SEASON_WEARABLES) {
      for (const line of Object.keys(LINES) as Line[]) {
        for (const stage of STAGES) {
          for (const form of stage === "adult" ? [undefined, ...FORMS] : [undefined]) {
            const pet = drawPet(line, stage, form ? { form } : {});
            const px = wearOverlay(pet, line, stage, { [w.slot]: w.id }, 0, form, pieces);
            const at = `${w.id} on ${line} ${stage} ${form ?? ""}`;
            expect(px.length, at).toBeGreaterThan(0);
            for (const [x, y] of px)
              expect(x >= 0 && x < pet.w && y >= 0 && y < pet.h, `${at} at ${x},${y}`).toBe(true);
          }
        }
      }
    }
    // a whole set worn together draws every piece of it, none lost off the picture
    for (const line of Object.keys(LINES) as Line[]) {
      const pet = drawPet(line, "adult", {});
      const outfit = { head: "lantern-hat", face: "firefly-blush", held: "rabbit-lantern" };
      const alone = Object.entries(outfit).map(
        ([slot, id]) => wearOverlay(pet, line, "adult", { [slot]: id }, 0, undefined, pieces).length,
      );
      const together = wearOverlay(pet, line, "adult", outfit, 0, undefined, pieces).length;
      expect(together).toBe(alone.reduce((a, b) => a + b, 0));
    }
  }, 30_000);
});

describe("season pass home pieces", () => {
  it("are four, two to each pass, with unique ids and names", () => {
    expect(SEASON_DECOR).toHaveLength(4);
    for (const set of Object.keys(SEASON_SETS)) expect(SEASON_DECOR.filter((d) => d.set === set)).toHaveLength(2);
    expect(new Set(SEASON_DECOR.map((d) => d.id)).size).toBe(4);
    const wearIds = new Set([...WEARABLES, ...SEASON_WEARABLES].map((w) => w.id));
    for (const d of SEASON_DECOR) expect(wearIds.has(d.id), d.id).toBe(false);
  });

  it("are drawn at the existing pieces' size, every row as wide as the first, only in colours they name", () => {
    for (const d of SEASON_DECOR) {
      const w = d.rows[0]!.length;
      expect(w, d.id).toBeGreaterThanOrEqual(7);
      expect(w, d.id).toBeLessThanOrEqual(16);
      expect(d.rows.length, d.id).toBeGreaterThanOrEqual(8);
      expect(d.rows.length, d.id).toBeLessThanOrEqual(16);
      for (const row of d.rows) {
        expect(row.length, `${d.id}: ${row}`).toBe(w);
        for (const ch of row) if (ch !== ".") expect(d.colors[ch], `${d.id} colour ${ch}`).toBeDefined();
      }
      for (const hex of Object.values(d.colors)) expect(hex, d.id).toMatch(HEX);
      // it stands on the floor: something is drawn on its bottom row
      expect(d.rows[d.rows.length - 1]!.replace(/\./g, "").length, d.id).toBeGreaterThan(0);
    }
  });
});
