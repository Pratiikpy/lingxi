/**
 * Row V: a week frozen by the real store, then checked by the public verifier (@lingxi/chain checkVillageWeek) as a
 * stranger would: every signature at its own moment, the count, the winner and the lessons after; and every kind of
 * tampering is caught: a hash that differs from VillageBook's, a choice or a rule changed after signing, a forged
 * verified mark, a vote counted twice, counts that do not add up.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { addKeeper, checkVillageWeek, signVillage } from "@lingxi/chain";
import { cleanVillageRule, tallySha256, villageWeek } from "@lingxi/game";
import { createVillageStore } from "../src/village";

const DAY = 86_400_000;
const BJ = 8 * 3_600_000;
const bj = (y: number, mo: number, d: number, h = 0) => Date.UTC(y, mo - 1, d, h) - BJ;
const MON = bj(2026, 12, 7);
const SAT = MON + 5 * DAY + 3_600_000;
const AFTER = bj(2026, 12, 13, 21);
const lesson = (i: number) =>
  cleanVillageRule({ when: { hunger: [i % 4], time: [(i >> 2) % 4] }, then: { want: 1 + (i % 7), mood: i % 4 } });

let dirs: string[] = [];
afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});

/** A week with two proposals and three votes, one of them verified, frozen; its tally and VillageBook's record. */
async function frozenWeek() {
  const dir = mkdtempSync(join(tmpdir(), "village-check-"));
  dirs.push(dir);
  const now = { t: MON - 3 * DAY };
  const s = createVillageStore(join(dir, "v.json"), () => now.t);
  const [a, b, c] = [0, 1, 2].map(() => privateKeyToAccount(generatePrivateKey()));
  const keeper = privateKeyToAccount(generatePrivateKey());
  for (const k of [a!, b!, c!]) s.seen(k.address, "1.1.1.1");
  const no = villageWeek(MON).no;
  now.t = MON + DAY;
  const propose = async (k: typeof a, r: ReturnType<typeof lesson>) => {
    const signed = await signVillage(k!, "propose", no, { rule: r }, now.t);
    return (s.propose(k!.address, r, JSON.stringify(signed)) as { id: string }).id;
  };
  const p1 = await propose(a, lesson(1));
  const p2 = await propose(b, lesson(2));
  now.t = SAT;
  const vote = async (k: typeof a, id: string, petId?: string) => {
    let signed = await signVillage(k!, "vote", no, petId ? { proposal: id, petId } : { proposal: id }, now.t);
    if (petId) signed = await addKeeper(keeper, signed);
    s.vote(k!.address, id, petId ? { petId, keeper: keeper.address } : null, JSON.stringify(signed));
  };
  await vote(a, p2);
  await vote(b, p2, "7");
  await vote(c, p1);
  now.t = AFTER;
  const closing = s.freeze(no);
  return { file: closing.tally!, recorded: { week: no, tally: closing.sha! }, p1, p2 };
}

describe("checking a village week as a stranger", () => {
  it("a true week checks: signatures, count, winner and the lessons after", async () => {
    const w = await frozenWeek();
    const r = await checkVillageWeek(w.file, w.recorded, []);
    expect(r.problems).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.winner).toEqual(lesson(2));
    expect(r.lessons).toEqual([lesson(2)]);
    expect(r.keeperReads).toBe(1);
  });

  it("a file whose hash is not VillageBook's is caught", async () => {
    const w = await frozenWeek();
    const r = await checkVillageWeek(w.file, { ...w.recorded, tally: tallySha256("another file") }, []);
    expect(r.problems).toContainEqual(expect.objectContaining({ kind: "hash" }));
  });

  it("a choice changed after signing, a rule changed, a forged verified mark and a doubled vote are each caught", async () => {
    const w = await frozenWeek();
    const t = JSON.parse(w.file) as {
      proposals: { rule: unknown }[];
      votes: { voter: string; proposal: string; verified: boolean; keeper?: string }[];
      result: unknown;
    };
    const edit = (f: (x: typeof t) => void) => {
      const x = JSON.parse(w.file) as typeof t;
      f(x);
      return JSON.stringify(x);
    };
    const check = (file: string) => checkVillageWeek(file, { ...w.recorded, tally: tallySha256(file) }, []);
    const moved = await check(edit((x) => (x.votes[2]!.proposal = w.p2)));
    expect(moved.problems).toContainEqual(
      expect.objectContaining({ kind: "vote", why: "the choice listed is not the choice signed" }),
    );
    const ruled = await check(edit((x) => (x.proposals[0]!.rule = lesson(9))));
    expect(ruled.problems).toContainEqual(
      expect.objectContaining({ kind: "proposal", why: "the rule listed is not the rule signed" }),
    );
    const forged = await check(
      edit((x) => {
        x.votes[0]!.verified = true;
        x.votes[0]!.keeper = x.votes[0]!.voter;
      }),
    );
    expect(forged.problems).toContainEqual(
      expect.objectContaining({ kind: "vote", why: "marked verified without its keeper's signature" }),
    );
    const doubled = await check(edit((x) => x.votes.push({ ...x.votes[0]! })));
    expect(doubled.problems).toContainEqual(expect.objectContaining({ kind: "doubleVote" }));
    expect(doubled.problems).toContainEqual(expect.objectContaining({ kind: "count" }));
  });

  it("a file that is not a tally says so, never passes", async () => {
    const r = await checkVillageWeek("not json", { week: 1, tally: tallySha256("not json") }, []);
    expect(r.ok).toBe(false);
    expect(r.problems).toContainEqual({ kind: "format" });
  });

  it("a backdated proposal, a vote noted outside the voting days, a file not in canonical form, and a duplicate id are caught", async () => {
    const w = await frozenWeek();
    type T = { proposals: { id: string; at: number }[]; votes: { at: number }[] };
    const edit = (f: (x: T) => void) => {
      const x = JSON.parse(w.file) as T;
      f(x);
      return JSON.stringify(x);
    };
    const check = (file: string) => checkVillageWeek(file, { ...w.recorded, tally: tallySha256(file) }, []);
    const backdated = await check(edit((x) => (x.proposals[0]!.at -= 3 * DAY)));
    expect(backdated.problems).toContainEqual(expect.objectContaining({ kind: "time" }));
    const early = await check(edit((x) => (x.votes[0]!.at = MON + DAY)));
    expect(early.problems).toContainEqual(
      expect.objectContaining({ kind: "time", why: "a vote noted outside its window" }),
    );
    const spaced = w.file.replace('"format":', '"format" :');
    expect((await check(spaced)).problems).toContainEqual({ kind: "notCanonical" });
    const twice = await check(edit((x) => x.proposals.push({ ...x.proposals[0]! })));
    expect(twice.problems).toContainEqual(expect.objectContaining({ kind: "duplicate", what: "proposal" }));
  });
});
