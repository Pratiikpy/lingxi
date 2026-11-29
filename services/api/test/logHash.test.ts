/** A114: a published diary is checked off the request thread, and junk costs the one who sends it. */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { ZERO_HASH, chainAll } from "@lingxi/game";
import { createDiaryStore } from "../src/diaries";
import { createLogHasher, hashHere } from "../src/logHash";
import { withDiaries } from "../src/server";

const NOW = Date.UTC(2026, 10, 20, 12);
const onChain = (logHash: string, days = 90) => ({ logHash, born: Math.floor(NOW / 1000) - days * 86_400 });
const junk = (petId: string, n: number) => {
  const w = Array.from({ length: n }, (_, i) => (i * 40_503 + 17) & 0xffff);
  return { petId, words: w, segments: [{ brainId: "1", words: w }] };
};
const tmp = () => mkdtempSync(join(tmpdir(), "lx-hash-"));

describe("a diary's hash is worked out off the request thread (A114)", () => {
  it("the worker's hash is the chain's", async () => {
    const words = junk("1", 2_000).words;
    // R110: a budget this test's own time allows (cold, on a busy machine, a first hash may pass the 5 s one); the
    // budget itself is tested below, at 1 ms
    expect(await createLogHasher({ budgetMs: 25_000 })(words)).toBe(chainAll(ZERO_HASH, words));
  });

  it("one runs at a time and a few wait; past that, and past the budget, the answer is null, never a guess", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const run = vi.fn(async () => {
      await gate;
      return "0x00";
    });
    const hash = createLogHasher({ run, atOnce: 1, waiting: 2 });
    // four callers from four networks: one runs, two wait, the fourth finds no room
    const asks = [1, 2, 3, 4].map((i) => hash([i], `198.51.100.${i}`));
    expect(await asks[3], "the fourth has no room").toBeNull();
    release();
    expect(await Promise.all(asks.slice(0, 3))).toEqual(["0x00", "0x00", "0x00"]);
    expect(await createLogHasher({ budgetMs: 1 })(junk("1", 100_000).words), "past its budget").toBeNull();
  });

  it("a junk post at the send limit leaves the server answering others while it is checked", async () => {
    const store = createDiaryStore(tmp(), { now: () => NOW });
    // R110: the hasher's worker started, and its code compiled, before the post: the server keeps one worker for every
    // hash (A145), so the post meets a warm one; cold, its first hash could pass the 5 s budget under a full parallel run
    // and be answered "busy", which is not what this test asks about
    const hash = createLogHasher({ budgetMs: 25_000 });
    expect(await hash([1], "198.51.100.9"), "the worker answers").not.toBeNull();
    const app = withDiaries(new Hono(), store, async () => onChain("0x" + "ab".repeat(32)), hash);
    const words = junk("5", 100_000);
    const body = JSON.stringify(words);
    // what the hash costs on this thread, measured now, so the bound holds on a busy machine as on an idle one
    const t0 = performance.now();
    chainAll(ZERO_HASH, words.words);
    const hashMs = performance.now() - t0;
    // the longest the thread went without a turn while the post was checked: a blocked thread delays every tick
    let last = performance.now();
    let stall = 0;
    const tick = setInterval(() => {
      const t = performance.now();
      stall = Math.max(stall, t - last);
      last = t;
    }, 5);
    const post = app.request("/api/pets/5/log", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.5" },
      body,
    });
    const answer = await post;
    clearInterval(tick);
    // the gap up to the answer counts too: a check that never yields leaves no tick at all
    stall = Math.max(stall, performance.now() - last);
    // checked on this thread the post would stall it for the whole hash; off it, for a fraction (its parse and copy)
    expect(
      stall,
      `the thread stalled ${Math.round(stall)} ms; the hash alone takes ${Math.round(hashMs)} ms here`,
    ).toBeLessThan(hashMs / 2);
    expect(await answer.json()).toEqual({ ok: false, reason: "mismatch" });
  });
});

describe("the hash queue is shared fairly, and the worker is kept (A145)", () => {
  it("a network waits in one place at a time, so its junk cannot shut out an honest publish", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const run = vi.fn(async () => {
      await gate;
      return "0x00";
    });
    const hash = createLogHasher({ run, atOnce: 1, waiting: 4 });
    const flood = [1, 2, 3, 4, 5].map((i) => hash([i], `2001:db8:145:${i}::/64`));
    const honest = hash([9], "198.51.100.145");
    const settled = await Promise.race([
      Promise.all(flood.slice(2)),
      new Promise((r) => setTimeout(() => r("waiting"), 50)),
    ]);
    expect(settled, "the flood's extra asks are answered at once").not.toBe("waiting");
    release();
    expect(await honest, "the honest publish was kept in line").toBe("0x00");
  });

  it("one worker serves many hashes, and a new one is started after a hash past its budget", async () => {
    // what is checked here is that one worker is kept, not how fast it is: a budget no busy test machine can run past
    // (the full suite runs every package at once), while the budget itself is checked just below with 1 ms
    const hash = createLogHasher({ budgetMs: 120_000 });
    const words = junk("1", 3_000).words;
    const want = chainAll(ZERO_HASH, words);
    const t = performance.now();
    for (let i = 0; i < 5; i++) expect(await hash(words, "198.51.100.1")).toBe(want);
    const five = performance.now() - t;
    expect(hash.workersStarted(), `one worker for five hashes (${Math.round(five)} ms)`).toBe(1);
    const slow = createLogHasher({ budgetMs: 1 });
    expect(await slow(junk("1", 100_000).words, "198.51.100.2")).toBeNull();
    // R110: the worker past its budget was ended, so the next hash is given a new one; counted, not timed (a fresh
    // hasher with a 5 s budget, as here before, met a cold worker and missed it on a busy machine)
    expect(await slow(junk("1", 100_000).words, "198.51.100.3")).toBeNull();
    expect(slow.workersStarted(), "a new worker after one past its budget").toBe(2);
  });

  it("a log that does not match costs its sender at least 64 KB of its day, however small", async () => {
    const store = createDiaryStore(tmp(), { now: () => NOW, perAddressBytesPerDay: 200_000 });
    let refused = 0;
    for (let i = 0; i < 10; i++) {
      const r = await store.publishLog(junk("9", 1), onChain("0x" + "ee".repeat(32)), "tiny-junk", hashHere);
      if (!r.ok && r.reason === "busy") refused++;
    }
    expect(refused, "four tiny junk posts spend a 200 KB day").toBeGreaterThanOrEqual(6);
  });
});

describe("cheap bounds come before the hash, and junk is charged (A114)", () => {
  it("a log refused for its age, for being older, or for its sender's bytes is never hashed", async () => {
    const store = createDiaryStore(tmp(), { now: () => NOW, perAddressBytesPerDay: 50_000 });
    const hash = vi.fn(hashHere);
    const good = junk("3", 4_000);
    expect(await store.publishLog(good, onChain(chainAll(ZERO_HASH, good.words)), "a", hash)).toEqual({
      ok: true,
      beats: 4_000,
    });
    hash.mockClear();
    // too long for a pet hatched a minute ago
    expect(
      await store.publishLog(junk("4", 9_000), { logHash: "0x00", born: Math.floor(NOW / 1000) - 60 }, "a", hash),
    ).toEqual({ ok: false, reason: "tooLong" });
    // shorter than the diary kept
    expect(await store.publishLog(junk("3", 100), onChain("0x00"), "b", hash)).toEqual({ ok: false, reason: "older" });
    // more than the sender may send today
    expect(await store.publishLog(junk("6", 20_000), onChain("0x00"), "a", hash)).toEqual({
      ok: false,
      reason: "busy",
    });
    expect(hash).not.toHaveBeenCalled();
  });

  it("a log that does not match spends its sender's bytes, so junk stops being hashed", async () => {
    const store = createDiaryStore(tmp(), { now: () => NOW, perAddressBytesPerDay: 100_000 });
    const hash = vi.fn(hashHere);
    const results: string[] = [];
    for (let i = 0; i < 6; i++) {
      const r = await store.publishLog(junk("8", 5_000), onChain("0x" + "cd".repeat(32)), "junk-sender", hash);
      results.push(r.ok ? "ok" : r.reason);
    }
    expect(results.filter((x) => x === "mismatch").length).toBeLessThan(6);
    expect(results.at(-1)).toBe("busy");
    expect(hash.mock.calls.length, "only the posts within the budget were hashed").toBe(
      results.filter((x) => x === "mismatch").length,
    );
    // another sender is not held up
    const good = junk("8", 5_000);
    const fair = await store.publishLog(
      { ...good, words: good.words.slice(0, 10), segments: [{ brainId: "1", words: good.words.slice(0, 10) }] },
      onChain(chainAll(ZERO_HASH, good.words.slice(0, 10))),
      "someone-else",
      hash,
    );
    expect(fair).toEqual({ ok: true, beats: 10 });
  });
});
