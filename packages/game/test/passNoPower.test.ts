/**
 * Plan 47 A4 done check 5 and A5: holding season passes or keepsakes changes nothing in play. A player whose world holds
 * two passes (their pieces worn and placed, the courtyard dressed and decorated) and a 百日 keepsake (its frame placed,
 * its 长命锁 worn), and the same player holding none, live the same life over many seeds: the pet's day and care, and
 * what a room gives at every step, world for world; and the pet itself carries nothing of them, so its growth, spars and
 * pay, which read only the pet, cannot differ. Then, so no later rule can start reading them, packages/game never
 * names a pass, the courtyard or a keepsake, and packages/world reads them only in the wardrobe, decor and milestone
 * rules that place and dress them.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";
import { STARTERS, compileProgram, fastBrain, stateBits } from "@lingxi/brain";
import {
  type WorldState,
  forage,
  newWorld,
  placeDecor,
  placeInYard,
  syncChainDecor,
  syncChainWear,
  syncYard,
  wear,
} from "@lingxi/world";
import { type Brain, care, catchUp, createPet, liveBeat } from "../src/sim";
import { BEAT_MS, DAY_MS, visibleMeters } from "../src/pet";
import { settleForm } from "../src/evolution";
import { xorshift } from "../src/spar";

const T0 = Date.UTC(2026, 11, 1, 2, 0, 0);
const LINES = ["gentle", "bold", "curious"] as const;
const brainFor = (line: (typeof LINES)[number]): Brain => {
  const p = STARTERS[line];
  return { fast: fastBrain(compileProgram(p)), nState: stateBits(p) };
};
const CARES = [{ kind: "feed", food: "apple" }, { kind: "play" }, { kind: "clean" }, { kind: "pet" }] as const;

const HELD = [
  "blossom-wreath",
  "petal-nose",
  "pinwheel",
  "blossom-vase",
  "wind-chime",
  "lantern-hat",
  "firefly-blush",
  "rabbit-lantern",
  "lantern-string",
  "riddle-stand",
  "frame-100",
  "longevity-lock",
];

/** The same world, holding both passes and a 百日 keepsake, with everything worn, placed and dressed. */
function withPasses(w: WorldState, petKey: string): WorldState {
  let x = syncYard(syncChainWear(syncChainDecor(w, HELD), HELD), ["blossom", "lantern"]);
  const step = (r: { ok: true; world: WorldState } | { ok: false; reason: string }) => {
    if (!r.ok) throw new Error(r.reason);
    x = r.world;
  };
  step(wear(x, petKey, "head", "blossom-wreath"));
  step(wear(x, petKey, "face", "longevity-lock"));
  step(wear(x, petKey, "held", "pinwheel"));
  step(placeDecor(x, "blossom-vase", 40, 90));
  step(placeDecor(x, "frame-100", 80, 70));
  step(placeInYard(x, "lantern-string", 60, 80));
  return x;
}
/** What play gives, without the fields that only hold the passes, so the two worlds can be compared. */
const playOf = (w: WorldState) => {
  const { wardrobe: _w, decor: _d, courtyard: _c, ...rest } = w;
  return rest;
};

describe("holding season passes or keepsakes gives no power (plan 47 A4, A5)", () => {
  for (let seed = 1; seed <= 12; seed++) {
    const rnd = xorshift(seed * 104_729);
    const line = LINES[seed % 3]!;
    const brain = brainFor(line);
    it(`seed ${seed}: a ${line} pet lives the same life with two passes and a keepsake as with none`, () => {
      let pet = createPet({ name: "Mochi", line, now: T0, tzOffsetMin: 480, brain });
      const plainWorld = newWorld(`seed-${seed}`);
      let passWorld = withPasses(plainWorld, String(pet.bornAt));
      let plain = plainWorld;
      let now = T0;
      for (let step = 0; step < 24; step++) {
        const r = rnd();
        now += (1 + (r % 240)) * BEAT_MS;
        pet = catchUp(pet, now, brain);
        const c = CARES[r % CARES.length]!;
        pet = liveBeat(care(pet, c as never, now, brain).pet, now + BEAT_MS, brain);
        // a room looked around in, at the same hour with the same energy, gives the same finds and the same world
        const a = forage(plain, now, visibleMeters(pet).energy);
        const b = forage(passWorld, now, visibleMeters(pet).energy);
        expect(b.ok).toBe(a.ok);
        if (a.ok && b.ok) {
          expect(playOf(b.world)).toEqual(playOf(a.world));
          plain = a.world;
          passWorld = b.world;
        } else expect(b).toEqual(a);
      }
      // the pass pieces and the courtyard are still as they were: play never touched them
      expect(passWorld.courtyard?.placed).toEqual([{ id: "lantern-string", x: 60, y: 80 }]);
      // the pet itself carries nothing of a pass or a keepsake (they live in the world's wardrobe, decor and
      // courtyard, read from X Layer): so its growth, a spar and its pay are the same functions of the same pet
      expect(Object.keys(pet).some((k) => /pass|yard|keepsake/i.test(k))).toBe(false);
      const grown = now + 9 * DAY_MS;
      expect(
        Object.keys(settleForm(catchUp(pet, grown, brain), grown)).some((k) => /pass|yard|keepsake/i.test(k)),
      ).toBe(false);
    });
  }
});

describe("no rule of play reads a pass, the courtyard or a keepsake", () => {
  const root = join(__dirname, "../..");
  const sources = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? sources(p) : /\.ts$/.test(n) && !/\.test\.ts$/.test(n) ? [p] : [];
    });
  const NAMES =
    /courtyard|PASS_PIECES|PASS_DECOR|isChainDecor|seasonPass|keepsake[A-Z]|longevity-lock|frame-(30|100|365)/;
  it("packages/game never names them", () => {
    expect(sources(join(root, "game/src")).filter((f) => NAMES.test(readFileSync(f, "utf8")))).toEqual([]);
  });
  it("packages/world names them only where they are worn, placed and dressed", () => {
    const hits = sources(join(root, "world/src"))
      .filter((f) => NAMES.test(readFileSync(f, "utf8")))
      .map((f) => basename(f));
    expect(hits.sort()).toEqual(["decor.ts", "wardrobe.ts", "world.ts"]);
  });
});
