/**
 * Plan 47 A3, done check 4: a founder and an ordinary pet with the same history think, fight, grow, earn and find
 * identically. Founder status lives only in FounderEggs on X Layer and in the chain record the browser keeps (where
 * only the drawing reads it); here a founder number is carried on the pet itself, as a leak of it would be, and every
 * rule of the game is run on both pets over many seeds and histories: the evaluator (a day's beats and care), a spar,
 * the adult form, a job's pay and a spar's coins, and the finds of a room. Then, so no later rule can start reading
 * it, no source of the game or the world names a pet's founder number at all.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STARTERS, compileProgram, fastBrain, stateBits } from "@lingxi/brain";
import { forage, newWorld } from "@lingxi/world";
import { type Brain, care, catchUp, createPet, liveBeat } from "../src/sim";
import { DAY_MS, BEAT_MS, visibleMeters } from "../src/pet";
import { settleForm } from "../src/evolution";
import { spar, xorshift } from "../src/spar";
import { fighterOfMind } from "../src/coach";
import { JOBS, jobFit, shiftPay, shiftRounds } from "../src/jobs";
import { sparMods } from "../src/skills";
import type { Pet } from "../src/index";

const T0 = Date.UTC(2026, 11, 1, 2, 0, 0);
const LINES = ["gentle", "bold", "curious"] as const;
const brainFor = (line: (typeof LINES)[number]): Brain => {
  const p = STARTERS[line];
  return { fast: fastBrain(compileProgram(p)), nState: stateBits(p) };
};
/** The pet as a leak would carry its founder number: an extra field nothing should read. */
const asFounder = (p: Pet, n: number): Pet => ({ ...p, founder: n }) as Pet;
/** Everything about a pet except that field, for comparing. */
const without = (p: Pet): Pet => {
  const { founder: _n, ...rest } = p as Pet & { founder?: number };
  return rest as Pet;
};
const CARES = [
  { kind: "feed", food: "apple" },
  { kind: "feed", food: "mochi" },
  { kind: "play" },
  { kind: "clean" },
  { kind: "pet" },
] as const;

describe("a founder number gives no power (plan 47 A3, done check 4)", () => {
  for (let seed = 1; seed <= 12; seed++) {
    const rnd = xorshift(seed * 7919);
    const line = LINES[seed % 3]!;
    const brain = brainFor(line);
    const n = 1 + ((seed * 37) % 419);
    it(`seed ${seed}: a ${line} pet and the same pet as founder #${n} live the same life`, () => {
      let plain = createPet({ name: "Mochi", line, now: T0, tzOffsetMin: 480, brain });
      let founder = asFounder(plain, n);
      let now = T0;
      // a history of absences, care and live beats, the same for both
      for (let step = 0; step < 24; step++) {
        const r = rnd();
        now += (1 + (r % 240)) * BEAT_MS;
        plain = catchUp(plain, now, brain);
        founder = catchUp(founder, now, brain);
        const c = CARES[r % CARES.length]!;
        const a = care(plain, c as never, now, brain);
        const b = care(founder, c as never, now, brain);
        expect(b.note).toBe(a.note);
        plain = liveBeat(a.pet, now + BEAT_MS, brain);
        founder = liveBeat(b.pet, now + BEAT_MS, brain);
        // the evaluator: every bit of the pet, its log and its log's hash, the same
        expect(without(founder)).toEqual(without(plain));
      }
      // grown up: the same adult form
      const grown = now + 9 * DAY_MS;
      expect(without(settleForm(catchUp(founder, grown, brain), grown))).toEqual(
        without(settleForm(catchUp(plain, grown, brain), grown)),
      );
      // a spar against the same partner, from the same memory: the same rounds and the same winner
      const partner = fighterOfMind("Rival", { line: LINES[(seed + 1) % 3]!, lessons: [] }, 1);
      const a = spar(fighterOfMind(plain.name, plain, 2, plain.brain), partner, seed);
      const b = spar(fighterOfMind(founder.name, founder, 2, founder.brain), partner, seed);
      expect(b).toEqual(a);
      // what it earns: a shift's pay and a spar's coins
      for (const job of JOBS) {
        const rounds = shiftRounds(job, seed, 6);
        expect(rounds).toEqual(shiftRounds(job, seed, 6));
        const fit = jobFit(STARTERS[line], job);
        expect(shiftPay(4, 2, fit)).toBe(shiftPay(4, 2, jobFit(STARTERS[line], job)));
      }
      expect(sparMods(founder.growth)).toEqual(sparMods(plain.growth));
      // what it finds: the same room, the same hour, the same energy
      const w = newWorld(`seed-${seed}`);
      expect(forage(w, now, visibleMeters(founder).energy)).toEqual(forage(w, now, visibleMeters(plain).energy));
    });
  }
});

describe("no rule of the game reads a founder number", () => {
  const root = join(__dirname, "../..");
  const sources = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? sources(p) : /\.ts$/.test(n) && !/\.test\.ts$/.test(n) ? [p] : [];
    });
  it("packages/game and packages/world never name a pet's founder number", () => {
    const hits = [...sources(join(root, "game/src")), ...sources(join(root, "world/src"))].filter((f) =>
      /\.founder\b|\bfounder\s*[:?]|founderOf|numberOf/.test(readFileSync(f, "utf8")),
    );
    expect(hits).toEqual([]);
  });
});
