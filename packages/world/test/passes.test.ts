/**
 * The season passes' pieces, the keepsakes' lock and frames, and the courtyard (plan 47 A4, A5), as the world's rules
 * hold them: worn and placed only while a wallet holds them, the set titles through the one sets rule, the courtyard's
 * own eight spaces, and a growing-up party due once on the right day.
 */
import { describe, expect, it } from "vitest";
import {
  MILESTONES,
  PASS_DECOR,
  PASS_PIECES,
  PIECES,
  YARD_SEASONS,
  YARD_SPACES,
  DECOR_BY_ID,
  daysLived,
  decorOf,
  dressYard,
  isChainDecor,
  isChainWear,
  newWorld,
  partiesDue,
  partyFlag,
  placeDecor,
  placeInYard,
  removeFromYard,
  setOf,
  syncChainDecor,
  syncChainWear,
  syncYard,
  wear,
  yardDress,
  yardOf,
} from "../src/index";

const DAY = 86_400_000;
const w0 = () => newWorld("passes");

describe("the season passes' pieces in the wardrobe", () => {
  it("are none of the wardrobe's own pieces, and each is held on X Layer", () => {
    for (const id of Object.keys(PASS_PIECES)) {
      expect(PIECES[id], id).toBeUndefined();
      expect(isChainWear(id), id).toBe(true);
    }
    expect(isChainWear("sunhat")).toBe(false);
  });

  it("are worn only while a wallet holds them, and come off when it no longer does", () => {
    const w = w0();
    expect(wear(w, "p", "head", "blossom-wreath")).toEqual({ ok: false, reason: "notOwned" });
    const held = syncChainWear(w, ["blossom-wreath", "petal-nose", "pinwheel"]);
    const on = wear(held, "p", "head", "blossom-wreath");
    expect(on.ok).toBe(true);
    if (!on.ok) return;
    expect(wear(held, "p", "face", "blossom-wreath")).toEqual({ ok: false, reason: "wrongSlot" });
    const gone = syncChainWear(on.world, []);
    expect(gone.wardrobe?.worn.p).toEqual({});
  });

  it("give their set title through the one sets rule, and a set mixed with another piece gives none", () => {
    expect(setOf({ head: "blossom-wreath", face: "petal-nose", held: "pinwheel" })).toBe("blossom-watcher");
    expect(setOf({ head: "lantern-hat", face: "firefly-blush", held: "rabbit-lantern" })).toBe("lantern-bearer");
    expect(setOf({ head: "straw-hat", face: "wheat-sprig", held: "apple-basket" })).toBe("harvest-hand");
    expect(setOf({ head: "earmuffs", face: "red-nose", held: "candied-haws" })).toBe("snow-walker");
    expect(setOf({ head: "straw-hat", face: "red-nose", held: "apple-basket" })).toBeNull();
    expect(setOf({ head: "blossom-wreath", face: "petal-nose" })).toBeNull();
    expect(setOf({ head: "blossom-wreath", face: "petal-nose", held: "rabbit-lantern" })).toBeNull();
    // the lock is a set of one, which the screens give no title
    expect(setOf({ face: "longevity-lock" })).toBe("keepsake");
  });
});

describe("every season's pass (plan 47 A4)", () => {
  it("gives three pieces, one in each slot, all of one set, and two home pieces of its season", () => {
    const bySet = new Map<string, string[]>();
    for (const [id, p] of Object.entries(PASS_PIECES))
      if (p.set !== "keepsake") bySet.set(p.set, [...(bySet.get(p.set) ?? []), id]);
    expect(bySet.size).toBe(YARD_SEASONS.length);
    for (const [set, ids] of bySet)
      expect(ids.map((id) => PASS_PIECES[id]!.slot).sort(), set).toEqual(["face", "head", "held"]);
    for (const season of YARD_SEASONS) {
      const pieces = Object.entries(PASS_DECOR).filter(([, v]) => "season" in v && v.season === season);
      expect(pieces, season).toHaveLength(2);
    }
  });

  it("names no piece the world already has, as a wearable or a home piece", () => {
    for (const id of [...Object.keys(PASS_PIECES), ...Object.keys(PASS_DECOR)]) {
      expect(DECOR_BY_ID[id], id).toBeUndefined();
      expect(PIECES[id], id).toBeUndefined();
    }
  });

  it("Harvest and Frost are held, worn, placed and open their courtyards as Blossom and Lantern do", () => {
    const w = syncChainDecor(syncChainWear(syncYard(w0(), ["harvest", "frost"]), ["straw-hat", "red-nose"]), [
      "haystack",
      "little-sled",
    ]);
    expect(yardDress(w)).toBe("harvest");
    const frost = dressYard(w, "frost");
    if (!frost.ok) throw new Error(frost.reason);
    expect(yardDress(frost.world)).toBe("frost");
    expect(wear(w, "p", "head", "straw-hat").ok).toBe(true);
    expect(wear(w, "p", "face", "red-nose").ok).toBe(true);
    expect(wear(w, "p", "held", "candied-haws")).toEqual({ ok: false, reason: "notOwned" });
    const placed = placeInYard(frost.world, "little-sled", 60, 100);
    if (!placed.ok) throw new Error(placed.reason);
    expect(placeDecor(w, "scarecrow", 40, 90).ok).toBe(false);
    expect(yardOf(syncChainDecor(placed.world, [])).placed).toEqual([]);
  });
});

describe("the passes' home pieces and the keepsakes' frames", () => {
  it("are held on X Layer: placed only while held, and they leave the home and the courtyard when not", () => {
    for (const id of Object.keys(PASS_DECOR)) expect(isChainDecor(id), id).toBe(true);
    const w = w0();
    expect(placeDecor(w, "blossom-vase", 60, 90).ok).toBe(false);
    const held = syncChainDecor(syncYard(w, ["blossom"]), ["blossom-vase", "wind-chime", "frame-30"]);
    const a = placeDecor(held, "blossom-vase", 60, 90);
    if (!a.ok) throw new Error(a.reason);
    const b = placeInYard(a.world, "frame-30", 40, 80);
    if (!b.ok) throw new Error(b.reason);
    const gone = syncChainDecor(b.world, ["wind-chime"]);
    expect(decorOf(gone).placed).toEqual([]);
    expect(yardOf(gone).placed).toEqual([]);
  });
});

describe("the courtyard", () => {
  it("opens with the first pass held, wears the chosen season while held, else the first held", () => {
    const w = w0();
    expect(yardDress(w)).toBeNull();
    const one = syncYard(w, ["lantern"]);
    expect(yardDress(one)).toBe("lantern");
    const two = syncYard(one, ["lantern", "blossom"]);
    expect(yardOf(two).held).toEqual(["blossom", "lantern"]);
    expect(yardDress(two)).toBe("blossom");
    const chosen = dressYard(two, "lantern");
    if (!chosen.ok) throw new Error(chosen.reason);
    expect(yardDress(chosen.world)).toBe("lantern");
    expect(dressYard(two, "frost").ok).toBe(false);
    // the chosen pass no longer held: the first held is worn
    expect(yardDress(syncYard(chosen.world, ["blossom"]))).toBe("blossom");
    expect(yardDress(syncYard(chosen.world, []))).toBeNull();
  });

  it("holds eight pieces of its own; a piece moves between it and the home, never in both", () => {
    let w = syncYard(w0(), ["blossom"]);
    const ids = ["fern", "lantern", "mushroom", "books", "rug", "lamp", "plant", "stool", "clock"];
    w = { ...w, decor: { owned: ids, placed: [] } };
    for (const [i, id] of ids.slice(0, YARD_SPACES).entries()) {
      const r = placeInYard(w, id, 20 + i * 10, 80);
      if (!r.ok) throw new Error(`${id}: ${r.reason}`);
      w = r.world;
    }
    expect(placeInYard(w, ids[YARD_SPACES]!, 50, 80)).toEqual({ ok: false, reason: "full" });
    const home = placeDecor(w, "fern", 30, 90);
    if (!home.ok) throw new Error(home.reason);
    expect(yardOf(home.world).placed.some((p) => p.id === "fern")).toBe(false);
    expect(decorOf(home.world).placed.some((p) => p.id === "fern")).toBe(true);
    const back = placeInYard(home.world, "fern", 30, 90);
    if (!back.ok) throw new Error(back.reason);
    expect(decorOf(back.world).placed.some((p) => p.id === "fern")).toBe(false);
    expect(removeFromYard(back.world, "fern").ok).toBe(true);
    expect(removeFromYard(w0(), "fern").ok).toBe(false);
  });

  it("is closed without a pass", () => {
    const w = { ...w0(), decor: { owned: ["fern"], placed: [] } };
    expect(placeInYard(w, "fern", 30, 80)).toEqual({ ok: false, reason: "noYard" });
  });
});

describe("a pet's growing-up days", () => {
  const born = Date.UTC(2026, 10, 15, 9);
  it("counts whole days lived, and a party is due once, on its day and after", () => {
    expect(daysLived(born, born + 29 * DAY + DAY - 1)).toBe(29);
    expect(partiesDue(born, born + 30 * DAY - 1, [])).toEqual([]);
    expect(partiesDue(born, born + 30 * DAY, []).map((m) => m.day)).toEqual([30]);
    expect(partiesDue(born, born + 101 * DAY, [partyFlag(born, 30)]).map((m) => m.day)).toEqual([100]);
    expect(partiesDue(born, born + 101 * DAY, [partyFlag(born, 30), partyFlag(born, 100)])).toEqual([]);
    // 周岁's scene is built later: listed, never due
    expect(partiesDue(born, born + 400 * DAY, []).map((m) => m.day)).toEqual([30, 100]);
  });
  it("keeps its flag in the form a world keeps flags in, one for each pet and day", () => {
    for (const m of MILESTONES) expect(partyFlag(born, m.day)).toMatch(/^[a-z0-9-]{1,32}$/);
    expect(partyFlag(born, 30)).not.toBe(partyFlag(born + 1, 30));
  });
});
