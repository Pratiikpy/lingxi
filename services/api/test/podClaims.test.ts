/**
 * Row M: the PoD claims index and its route. Claims are summed by the wallet they went to, up to the game's own head
 * less a few confirmations (the wide node never leads it further); a window the wide node does not answer is read from
 * the game's node in 100-block steps and the wide node is rested; a log that is not the contract's, outside its window,
 * removed by a reorg, malformed or repeated is left out; the sum is checked against the contract's own totalMined and
 * the index starts again when it differs; a damaged store is read again; a restart never counts a claim twice; the
 * route says the level, the FAB, the latest claims and whether the index has caught up, to any origin.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { afterEach, describe, expect, it } from "vitest";
import { FAB_UNIT } from "@lingxi/game";
import {
  CONFIRMATIONS,
  NARROW_WINDOW,
  POD_MINING,
  WIDE_WINDOW,
  createPodClaims,
  type ClaimLog,
} from "../src/podClaims";
import { withLamp } from "../src/routes/lamp";

const A = "0x" + "a".repeat(40);
const B = "0x" + "b".repeat(40);
const FROM = 1_000;
const tx = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;

interface Claim {
  block: number;
  to: string;
  amount: bigint;
  address?: string;
  removed?: boolean;
}

/** A chain with claims at given blocks; `wide` may be down, lag, or report a head of its own. */
function chain(
  claims: Claim[],
  head: number,
  o: { wideDown?: boolean; wideHead?: number; wideRepeats?: boolean } = {},
) {
  const asked: Array<{ node: string; from: number; to: number }> = [];
  const node = (name: string, max: number, down: boolean, ownHead: number, repeats: boolean) => ({
    getBlockNumber: async () => BigInt(ownHead),
    getLogs: async (q: { fromBlock: bigint; toBlock: bigint }): Promise<readonly ClaimLog[]> => {
      const from = Number(q.fromBlock);
      const to = Number(q.toBlock);
      asked.push({ node: name, from, to });
      if (down) throw new Error("not answering");
      if (to - from + 1 > max) throw new Error(`block range greater than ${max} max`);
      const logs = claims
        .filter((c) => c.block >= from && c.block <= to)
        .map((c, i) => ({
          address: c.address ?? POD_MINING,
          args: { to: c.to, amount: c.amount },
          blockNumber: BigInt(c.block),
          transactionHash: tx(c.block),
          logIndex: i,
          removed: c.removed ?? false,
        }));
      return repeats ? [...logs, ...logs] : logs;
    },
  });
  return {
    wide: node("wide", WIDE_WINDOW, !!o.wideDown, o.wideHead ?? head, !!o.wideRepeats),
    narrow: node("narrow", NARROW_WINDOW, false, head, false),
    asked,
  };
}
const totalOf = (claims: Claim[], upTo = Infinity) =>
  claims
    .filter((c) => c.block <= upTo && !c.removed && (c.address ?? POD_MINING) === POD_MINING)
    .reduce((t, c) => t + c.amount, 0n);

let dirs: string[] = [];
afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});
const storeFile = () => {
  const d = mkdtempSync(join(tmpdir(), "pod-claims-"));
  dirs.push(d);
  return join(d, "pod-claims.json");
};
const index = (c: ReturnType<typeof chain>, claims: Claim[], more: Record<string, unknown> = {}) =>
  createPodClaims({
    rpc: "",
    wide: c.wide,
    narrow: c.narrow,
    fromBlock: FROM,
    paceMs: 0,
    totalMinedAt: async (b) => totalOf(claims, Number(b)),
    ...more,
  });

describe("the PoD claims index", () => {
  it("sums claims by wallet through the wide node, up to the head less a few confirmations", async () => {
    const claims = [
      { block: 1_010, to: A, amount: 5n * FAB_UNIT },
      { block: 30_000, to: B, amount: 1n },
      { block: 60_500, to: A, amount: 6n * FAB_UNIT },
    ];
    const c = chain(claims, 70_000);
    const idx = index(c, claims);
    expect(await idx.catchUp()).toBe(3);
    expect(idx.wallet(A)).toMatchObject({ total: String(11n * FAB_UNIT), count: 2 });
    expect(idx.wallet(A)?.last[0]?.block).toBe(60_500);
    expect(idx.status()).toMatchObject({ readTo: 70_000 - CONFIRMATIONS, head: 70_000, wallets: 2 });
    expect(idx.status().total).toBe(String(11n * FAB_UNIT + 1n));
    expect(c.asked.filter((q) => q.node === "wide").length).toBeGreaterThan(0);
  });

  it("a wide node reporting a head far ahead never leads the index past the game's own head", async () => {
    const claims = [{ block: 1_010, to: A, amount: 2n }];
    const c = chain(claims, 2_000, { wideHead: 9_000_000 });
    const idx = index(c, claims);
    await idx.catchUp();
    expect(idx.status().readTo).toBe(2_000 - CONFIRMATIONS);
  });

  it("falls back to the game's node in 100-block steps when the wide node does not answer, and rests it", async () => {
    const claims = [{ block: 1_150, to: A, amount: 3n }];
    const c = chain(claims, 1_299 + CONFIRMATIONS, { wideDown: true });
    const idx = index(c, claims);
    await idx.catchUp();
    expect(idx.wallet(A)?.total).toBe("3");
    expect(c.asked.filter((q) => q.node === "narrow").map((q) => q.to - q.from + 1)).toEqual([100, 100, 100]);
    expect(
      c.asked.filter((q) => q.node === "wide"),
      "asked once, then rested",
    ).toHaveLength(1);
    expect(idx.status().readTo).toBe(1_299);
  });

  it("leaves out a log that is another contract's, removed by a reorg, or repeated", async () => {
    const claims = [
      { block: 1_010, to: A, amount: 4n },
      { block: 1_020, to: A, amount: 100n, address: "0x" + "c".repeat(40) },
      { block: 1_030, to: B, amount: 7n, removed: true },
    ];
    const c = chain(claims, 2_000, { wideRepeats: true });
    const idx = index(c, claims);
    expect(await idx.catchUp()).toBe(1);
    expect(idx.wallet(A)).toMatchObject({ total: "4", count: 1 });
    expect(idx.wallet(B)).toBeNull();
  });

  it("starts again when its sum is not the contract's own totalMined", async () => {
    const claims = [{ block: 1_010, to: A, amount: 4n }];
    const c = chain(claims, 2_000);
    const idx = index(c, claims, { totalMinedAt: async () => 999n });
    await idx.catchUp();
    expect(idx.status()).toMatchObject({ readTo: FROM - 1, total: "0" });
  });

  it("keeps its place: a restart resumes and never counts a claim twice; a damaged store is read again", async () => {
    const file = storeFile();
    const claims = [{ block: 1_500, to: A, amount: 7n }];
    const c = chain(claims, 2_000);
    await index(c, claims, { store: file }).catchUp();
    const again = index(c, claims, { store: file });
    expect(await again.catchUp()).toBe(0);
    expect(again.wallet(A)).toMatchObject({ total: "7", count: 1 });
    writeFileSync(file, JSON.stringify({ v: 2, next: "soon", total: "0", wallets: {} }));
    const damaged = index(c, claims, { store: file });
    expect(damaged.status().readTo, "a store of the wrong shape is read again from the start").toBe(FROM - 1);
  });
});

describe("the lamp route", () => {
  it("says the level, the FAB, the latest claims and whether the index has caught up, to any origin", async () => {
    const claims = [{ block: 1_010, to: A, amount: 250n * FAB_UNIT }];
    const c = chain(claims, 1_200);
    const idx = index(c, claims);
    await idx.catchUp();
    const app = withLamp(new Hono(), idx);
    const res = await app.request(`/api/lamp/${A}`, { headers: { origin: "https://dweb.example" } });
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(await res.json()).toMatchObject({ ok: true, fab: "250", level: 3, claims: 1, caughtUp: true });
    expect(await (await app.request(`/api/lamp/${B}`)).json()).toMatchObject({
      ok: true,
      level: 0,
      claims: 0,
      fab: "0",
    });
    expect((await app.request("/api/lamp/not-a-wallet")).status).toBe(400);
  });

  it("says it has not caught up while the index is far behind the head", async () => {
    const c = chain([], 500_000);
    const idx = index(c, []);
    await idx.catchUp(1);
    const app = withLamp(new Hono(), idx);
    expect(await (await app.request(`/api/lamp/${A}`)).json()).toMatchObject({ caughtUp: false });
  });
});
