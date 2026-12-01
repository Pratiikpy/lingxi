/**
 * Row V (BUILD-STATUS 399): the week's close, step by step, resumable. Frozen; the brain taped out (its transaction
 * kept the moment it is sent); its circuit read from that transaction; the week recorded in VillageBook (unless the
 * book already has it); the tally file stored on TapeRelay; done. A crash at any point resumes without sending a
 * second tape-out or a second record. A week no one won keeps the brain and is still recorded once a brain exists.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanVillageRule, villageWeek } from "@lingxi/game";
import { createVillageStore } from "../src/village";
import { type CloseIo, runClose } from "../src/villageClose";

const DAY = 86_400_000;
const BJ = 8 * 3_600_000;
const bj = (y: number, mo: number, d: number, h = 0) => Date.UTC(y, mo - 1, d, h) - BJ;
const MON = bj(2026, 12, 7);
const SAT = MON + 5 * DAY + 3_600_000;
const AFTER = bj(2026, 12, 13, 21);
const lesson = (i: number) =>
  cleanVillageRule({ when: { hunger: [i % 4], time: [(i >> 2) % 4] }, then: { want: 1 + (i % 7), mood: i % 4 } });
const A = "0x" + "a".repeat(40);

let dirs: string[] = [];
afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});

function week(withVote: boolean) {
  const dir = mkdtempSync(join(tmpdir(), "village-close-"));
  dirs.push(dir);
  const now = { t: MON - 3 * DAY };
  const s = createVillageStore(join(dir, "v.json"), () => now.t);
  s.seen(A, "1.1.1.1");
  now.t = MON + DAY;
  const id = (s.propose(A, lesson(1), "{}") as { id: string }).id;
  now.t = SAT;
  if (withVote) s.vote(A, id, null, "{}");
  now.t = AFTER;
  return { s, file: join(dir, "v.json"), no: villageWeek(MON).no, now };
}

function io(over: Partial<CloseIo> = {}) {
  const calls: string[] = [];
  const base: CloseIo = {
    processor: "0x00000000000000000000000000000000000000c1",
    tapeOut: async () => (calls.push("tapeOut"), "0xtape"),
    circuitFromTx: async (tx) => (calls.push(`circuit ${tx}`), 41n),
    recorded: async () => (calls.push("recorded?"), false),
    record: async (no, cpu, id, sha) => (calls.push(`record ${no} ${id} ${sha.slice(0, 6)}`), "0xrecord"),
    store: async () => (calls.push("store"), "manifest1"),
  };
  return { io: { ...base, ...over }, calls };
}

describe("the week's close", () => {
  it("a winner: taped out, read back, recorded, stored, done; the brain is the new one", async () => {
    const { s, no } = week(true);
    const { io: x, calls } = io();
    await runClose(s, no, x);
    expect(calls).toEqual([
      "tapeOut",
      "circuit 0xtape",
      "recorded?",
      `record ${no} 41 0x${s.closing(no)!.sha!.slice(2, 6)}`,
      "store",
    ]);
    expect(s.closing(no)).toMatchObject({
      tapeTx: "0xtape",
      circuitId: "41",
      recordTx: "0xrecord",
      manifest: "manifest1",
      done: true,
    });
    expect(s.view().lessons[0]).toEqual(lesson(1));
    expect(s.view().circuitId).toBe("41");
  });

  it("a crash after the tape-out was sent resumes from its transaction, never sending a second", async () => {
    const { s, file, no, now } = week(true);
    const first = io({ circuitFromTx: async () => Promise.reject(new Error("the PC went down")) });
    await expect(runClose(s, no, first.io)).rejects.toThrow("the PC went down");
    expect(first.calls).toEqual(["tapeOut"]);
    const again = createVillageStore(file, () => now.t);
    const second = io();
    await runClose(again, no, second.io);
    expect(second.calls[0], "no second tape-out").toBe("circuit 0xtape");
    expect(second.calls).not.toContain("tapeOut");
    expect(again.closing(no)?.done).toBe(true);
  });

  it("a week VillageBook already has is not recorded twice", async () => {
    const { s, no } = week(true);
    const { io: x, calls } = io({ recorded: async () => true });
    await runClose(s, no, x);
    expect(calls.some((c) => c.startsWith("record "))).toBe(false);
    expect(s.closing(no)).toMatchObject({ recordTx: "already", done: true });
  });

  it("a week no one won keeps the brain; recorded once a brain exists, with nothing taped out", async () => {
    const { s, no } = week(false);
    const { io: x, calls } = io();
    await runClose(s, no, x);
    expect(calls, "no brain yet: nothing to record").toEqual(["store"]);
    expect(s.closing(no)).toMatchObject({ winner: null, done: true });
    expect(s.view().lessons).toEqual([]);
  });

  it("without TapeRelay storage set up, the week still closes and says the file is on the server only", async () => {
    const { s, no } = week(true);
    const { io: x } = io({ store: undefined });
    await runClose(s, no, x);
    expect(s.closing(no)?.manifest).toBeUndefined();
    expect(s.closing(no)?.done).toBe(true);
  });
});
