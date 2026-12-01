/**
 * Row V, the village pet (BUILD-STATUS 399): the server's store of the week. Proposals Monday to Friday, votes
 * Saturday and Sunday until 20:00 Beijing time, then closed; a voter key votes only once the server has known it two
 * days; three new keys per address a day; one vote per key a week and one verified vote per pet; two proposals per key
 * a week and forty open at once; everything survives a restart.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanVillageRule, countVotes, tallySha256, villageWeek, weekStart } from "@lingxi/game";
import { createVillageStore } from "../src/village";

const DAY = 86_400_000;
const BJ = 8 * 3_600_000;
/** a moment given in Beijing time */
const bj = (y: number, mo: number, d: number, h = 0) => Date.UTC(y, mo - 1, d, h) - BJ;
const MON = bj(2026, 12, 7); // a Monday
const SAT = MON + 5 * DAY + 3_600_000;
/** 128 different lessons: how hungry, the time of day, whether you are there, and how rested */
const lesson = (i: number) =>
  cleanVillageRule({
    when: { hunger: [i % 4], time: [(i >> 2) % 4], owner: [(i >> 4) % 2], energy: [(i >> 5) % 4] },
    then: { want: 1 + (i % 7), mood: i % 4 },
  });
const A = "0x" + "a".repeat(40);
const B = "0x" + "b".repeat(40);
const sig = (n: number) => `{"signed":${n}}`;

let dirs: string[] = [];
afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});
function store(now: { t: number }) {
  const dir = mkdtempSync(join(tmpdir(), "village-"));
  dirs.push(dir);
  const file = join(dir, "village.json");
  return { s: createVillageStore(file, () => now.t), file };
}

describe("the village week on the server", () => {
  it("takes proposals Monday to Friday, and votes only Saturday and Sunday", () => {
    const now = { t: MON - 3 * DAY };
    const { s } = store(now);
    expect(s.seen(A, "1.1.1.1")).toBe(true);
    now.t = MON + DAY;
    const p = s.propose(A, lesson(1), sig(1));
    expect(p).toMatchObject({ ok: true });
    const id = (p as { id: string }).id;
    expect(s.vote(A, id, null, sig(2))).toEqual({ ok: false, reason: "notVoting" });
    now.t = SAT;
    expect(s.propose(A, lesson(2), sig(3))).toEqual({ ok: false, reason: "notProposing" });
    expect(s.vote(A, id, null, sig(4))).toMatchObject({ ok: true });
    now.t = bj(2026, 12, 13, 20) + 60_000; // Sunday 20:01
    expect(s.vote(B, id, null, sig(5))).toEqual({ ok: false, reason: "notVoting" });
  });

  it("a key votes only after the server has known it two days", () => {
    const now = { t: SAT - DAY };
    const { s } = store(now);
    s.seen(B, "2.2.2.2");
    now.t = MON + DAY;
    s.seen(A, "1.1.1.1");
    const id = (s.propose(A, lesson(3), sig(1)) as { id: string }).id;
    now.t = SAT;
    expect(s.vote(B, id, null, sig(2))).toEqual({ ok: false, reason: "tooNew" });
    now.t = SAT - DAY + 2 * DAY + 1;
    expect(s.vote(B, id, null, sig(3))).toMatchObject({ ok: true });
  });

  it("three new keys an address a day, a key it already knows always passes", () => {
    const now = { t: MON };
    const { s } = store(now);
    const keys = [1, 2, 3, 4].map((n) => "0x" + String(n).repeat(40));
    expect(keys.map((k) => s.seen(k, "9.9.9.9"))).toEqual([true, true, true, false]);
    expect(s.seen(keys[0]!, "9.9.9.9"), "known").toBe(true);
    now.t += DAY;
    expect(s.seen(keys[3]!, "9.9.9.9"), "the next day").toBe(true);
  });

  it("one vote a key a week, one verified vote a pet a week", () => {
    const now = { t: MON - 3 * DAY };
    const { s } = store(now);
    s.seen(A, "1.1.1.1");
    s.seen(B, "2.2.2.2");
    now.t = MON + DAY;
    const id = (s.propose(A, lesson(4), sig(1)) as { id: string }).id;
    now.t = SAT;
    expect(s.vote(A, id, { petId: "4", keeper: B }, sig(2))).toMatchObject({ ok: true, verified: true });
    expect(s.vote(A, id, null, sig(3))).toEqual({ ok: false, reason: "voted" });
    expect(s.vote(B, id, { petId: "4", keeper: B }, sig(4))).toEqual({ ok: false, reason: "petVoted" });
    expect(s.vote(B, "nope", null, sig(5))).toEqual({ ok: false, reason: "noProposal" });
  });

  it("two proposals a key a week, forty open at once, duplicates and unfit rules refused", () => {
    const now = { t: MON - 3 * DAY };
    const { s } = store(now);
    s.seen(A, "1.1.1.1");
    now.t = MON + DAY;
    expect(s.propose(A, lesson(5), sig(1))).toMatchObject({ ok: true });
    expect(s.propose(A, lesson(5), sig(2))).toMatchObject({ ok: false, reason: "duplicate" });
    expect(s.propose(A, lesson(6), sig(3))).toMatchObject({ ok: true });
    expect(s.propose(A, lesson(7), sig(4))).toEqual({ ok: false, reason: "tooMany" });
    const others = Array.from({ length: 45 }, (_, i) => "0x" + i.toString(16).padStart(40, "c"));
    let full = 0;
    for (const [i, k] of others.entries()) {
      now.t = MON + DAY + i * 3; // keys from many addresses
      s.seen(k, `10.0.${i}.1`);
      const r = s.propose(k, lesson(40 + i), sig(10 + i));
      if (!r.ok && r.reason === "full") full++;
    }
    expect(s.view().proposals.length).toBe(40);
    expect(full).toBeGreaterThan(0);
  });

  it("survives a restart: the week, the keys and the lessons", () => {
    const now = { t: MON - 3 * DAY };
    const { s, file } = store(now);
    s.seen(A, "1.1.1.1");
    now.t = MON + DAY;
    const id = (s.propose(A, lesson(9), sig(1)) as { id: string }).id;
    const again = createVillageStore(file, () => now.t);
    expect(again.view().proposals.map((p) => p.id)).toEqual([id]);
    now.t = SAT;
    expect(again.vote(A, id, null, sig(2))).toMatchObject({ ok: true });
  });

  it("the view: the week, its phase, its close, the proposals with their counts, and the brain's lessons", () => {
    const now = { t: MON - 3 * DAY };
    const { s } = store(now);
    s.seen(A, "1.1.1.1");
    now.t = MON + DAY;
    s.propose(A, lesson(10), sig(1));
    const v = s.view();
    expect(v.week).toBe(villageWeek(now.t).no);
    expect(v.phase).toBe("propose");
    expect(v.opened).toBe(weekStart(v.week));
    expect(v.proposals[0]).toMatchObject({ votes: 0, verified: 0 });
    expect(v.lessons).toEqual([]);
  });

  it("at the close: the week is due, frozen once into its tally file, and its finished steps are kept", () => {
    const now = { t: MON - 3 * DAY };
    const { s, file } = store(now);
    s.seen(A, "1.1.1.1");
    s.seen(B, "2.2.2.2");
    now.t = MON + DAY;
    const a = (s.propose(A, lesson(11), sig(1)) as { id: string }).id;
    const b = (s.propose(B, lesson(12), sig(2)) as { id: string }).id;
    now.t = SAT;
    s.vote(A, b, null, sig(3));
    s.vote(B, b, { petId: "7", keeper: B }, sig(4));
    const no = villageWeek(now.t).no;
    expect(s.toClose(), "not before 20:00 on Sunday").toEqual([]);
    now.t = bj(2026, 12, 13, 20) + 1;
    expect(s.toClose()).toEqual([no]);
    const c = s.freeze(no);
    expect(c.winner).toBe(b);
    expect(c.sha).toBe(tallySha256(c.tally!));
    expect(c.lessons?.[0]).toEqual(lesson(12));
    const parsed = JSON.parse(c.tally!) as { proposals: unknown[]; votes: unknown[]; result: unknown };
    expect(parsed.proposals).toHaveLength(2);
    expect(parsed.result).toEqual(
      countVotes(
        [
          { id: a, at: 0 },
          { id: b, at: 0 },
        ],
        [
          { proposal: b, verified: false },
          { proposal: b, verified: true },
        ],
      ),
    );
    expect(s.freeze(no), "frozen once").toEqual(c);
    s.step(no, { circuitId: "31", tapeTx: "0xt" });
    expect(s.view().lessons, "the brain changes only when the close is done").toEqual([]);
    s.step(no, { recordTx: "0xr", manifest: "m", done: true });
    expect(s.toClose()).toEqual([]);
    expect(s.view().lessons[0]).toEqual(lesson(12));
    expect(s.view().circuitId).toBe("31");
    const again = createVillageStore(file, () => now.t);
    expect(again.history()).toEqual([
      {
        week: no,
        closing: expect.objectContaining({ circuitId: "31", done: true }),
        proposals: 2,
        votes: 2,
        verified: 1,
        voters: 2,
      },
    ]);
  });

  it("a week with no votes keeps the brain as it was", () => {
    const now = { t: MON - 3 * DAY };
    const { s } = store(now);
    s.seen(A, "1.1.1.1");
    now.t = MON + DAY;
    s.propose(A, lesson(13), sig(1));
    now.t = bj(2026, 12, 13, 21);
    const c = s.freeze(villageWeek(MON).no);
    expect(c.winner).toBeNull();
    expect(c.lessons).toEqual([]);
  });
});
