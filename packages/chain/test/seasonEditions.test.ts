/**
 * The seasons a deployed SeasonPass still lacks, and what each season's edition holds (plan 47 A4): the logic
 * add-season-editions.ts runs before it writes anything to the chain or the record.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ALL_EDITIONS,
  MAX_ITEM_NAME,
  editionPieces,
  pieceName,
  seasonsToAdd,
  withSeasons,
} from "../scripts/lib/seasonEditions";
import { PASS_SEASONS } from "../src/seasonPass";

const record = JSON.parse(readFileSync(resolve(__dirname, "../deployments/xlayer.json"), "utf8")) as {
  seasonItems: Record<string, Record<string, number>>;
};

describe("each season's edition", () => {
  it("is five pieces of the art package in the contract's order: head, face, held, two home pieces", () => {
    expect(ALL_EDITIONS.harvest).toEqual(["straw-hat", "wheat-sprig", "apple-basket", "haystack", "scarecrow"]);
    expect(ALL_EDITIONS.frost).toEqual(["earmuffs", "red-nose", "candied-haws", "snow-lantern", "little-sled"]);
    for (const s of PASS_SEASONS) expect(new Set(editionPieces(s)).size, s).toBe(5);
    expect(new Set(PASS_SEASONS.flatMap((s) => ALL_EDITIONS[s])).size).toBe(20);
  });

  it("lists Blossom and Lantern exactly as they were deployed on X Layer (ids in the same order)", () => {
    for (const s of ["blossom", "lantern"] as const)
      expect(Object.keys(record.seasonItems[s]!)).toEqual(ALL_EDITIONS[s]);
  });

  it("names every piece within the market's limit", () => {
    for (const s of PASS_SEASONS)
      for (const p of ALL_EDITIONS[s]) {
        expect(Buffer.byteLength(pieceName(p)), p).toBeLessThanOrEqual(MAX_ITEM_NAME);
        expect(pieceName(p).length, p).toBeGreaterThan(0);
      }
    expect(() => pieceName("nothing")).toThrow(/no season piece/);
  });
});

describe("seasonsToAdd", () => {
  const twoOn = { blossom: { a: 1 }, lantern: { b: 2 } };
  it("adds the missing seasons, in season order, all of them when none are named", () => {
    expect(seasonsToAdd(["blossom", "lantern"], twoOn)).toEqual(["harvest", "frost"]);
    expect(seasonsToAdd(["blossom", "lantern"], twoOn, ["frost", "harvest"])).toEqual(["harvest", "frost"]);
    expect(seasonsToAdd(["blossom", "lantern"], twoOn, ["harvest"])).toEqual(["harvest"]);
    expect(seasonsToAdd([], {})).toEqual([...PASS_SEASONS]);
    expect(seasonsToAdd([...PASS_SEASONS], { ...twoOn, harvest: { c: 3 }, frost: { d: 4 } })).toEqual([]);
  });

  it("on the live record, adds exactly Harvest and Frost", () => {
    expect(seasonsToAdd(["blossom", "lantern"], record.seasonItems as never)).toEqual(["harvest", "frost"]);
  });

  it("refuses when the chain and the record disagree, or the request is wrong", () => {
    expect(() => seasonsToAdd(["blossom", "lantern"], { blossom: { a: 1 } })).toThrow(/not in the deployment record/);
    expect(() => seasonsToAdd(["blossom"], twoOn)).toThrow(/chain has no lantern edition/);
    expect(() => seasonsToAdd(["blossom", "lantern"], twoOn, ["lantern"])).toThrow(/already on chain/);
    expect(() => seasonsToAdd(["blossom", "lantern"], twoOn, ["winter"])).toThrow(/not a season/);
    expect(() => seasonsToAdd(["blossom", "lantern"], twoOn, ["frost", "frost"])).toThrow(/named twice/);
  });
});

describe("withSeasons", () => {
  it("keeps the earlier seasons' ids and adds the new ones in season order", () => {
    const out = withSeasons(record.seasonItems as never, { frost: { earmuffs: 28 }, harvest: { "straw-hat": 23 } });
    expect(Object.keys(out)).toEqual(["blossom", "lantern", "harvest", "frost"]);
    expect(out.blossom).toEqual(record.seasonItems.blossom);
    expect(out.lantern).toEqual(record.seasonItems.lantern);
    expect(() => withSeasons(record.seasonItems as never, { blossom: { x: 1 } })).toThrow(/already recorded/);
  });
});
