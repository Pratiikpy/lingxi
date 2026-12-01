/**
 * Row M: the PoD claims index and its route. Claims are summed by the wallet they went to; the wide node is read in
 * wide windows, and a window it does not answer is read again from the game's node in 100-block steps; the place is
 * kept, so a restart resumes and never counts a claim twice; the route says the level, the FAB, the latest claims and
 * whether the index has caught up; a malformed address is refused; every reader may read it.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { afterEach, describe, expect, it } from "vitest";
import { FAB_UNIT } from "@lingxi/game";
import { createPodClaims, NARROW_WINDOW, WIDE_WINDOW } from "../src/podClaims";
import { withLamp } from "../src/routes/lamp";

const A = "0x" + "a".repeat(40);
const B = "0x" + "b".repeat(40);
const FROM = 1_000;

/** A chain with claims at given blocks; `wideDown` makes the wide node refuse every query. */
function chain(claims: Array<{ block: number; to: string; amount: bigint }>, head: number, wideDown = false) {
  const asked: Array<{ node: string; from: number; to: number }> = [];
  const node = (name: string, max: number, down: boolean) => ({
    getBlockNumber: async () => BigInt(head),
    getLogs: async (q: { fromBlock?: bigint; toBlock?: bigint }) => {
      const from = Number(q.fromBlock);
      const to = Number(q.toBlock);
      asked.push({ node: name, from, to });
      if (down) throw new Error("not answering");
      if (to - from + 1 > max) throw new Error(`block range greater than ${max} max`);
      return claims
        .filter((c) => c.block >= from && c.block <= to)
        .map((c, i) => ({
          args: { to: c.to, amount: c.amount },
          blockNumber: BigInt(c.block),
          transactionHash: `0x${c.block.toString(16).padStart(8, "0")}${String(i).padStart(56, "0")}`,
        }));
    },
  });
  return { wide: node("wide", WIDE_WINDOW, wideDown), narrow: node("narrow", NARROW_WINDOW, false), asked };
}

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

describe("the PoD claims index", () => {
  it("sums claims by wallet through the wide node, and its total is every claim", async () => {
    const c = chain(
      [
        { block: 1_010, to: A, amount: 5n * FAB_UNIT },
        { block: 30_000, to: B, amount: 1n },
        { block: 60_500, to: A, amount: 6n * FAB_UNIT },
      ],
      70_000,
    );
    const idx = createPodClaims({ rpc: "", wide: c.wide, narrow: c.narrow, fromBlock: FROM, paceMs: 0 });
    expect(await idx.catchUp()).toBe(3);
    expect(idx.wallet(A.toUpperCase().replace("0X", "0x"))).toMatchObject({ total: String(11n * FAB_UNIT), count: 2 });
    expect(idx.wallet(A)?.last[0]?.block).toBe(60_500);
    expect(idx.status()).toMatchObject({
      readTo: 70_000,
      head: 70_000,
      total: String(11n * FAB_UNIT + 1n),
      wallets: 2,
    });
    expect(c.asked.every((q) => q.node === "wide")).toBe(true);
  });

  it("falls back to the game's node in 100-block steps when the wide node does not answer", async () => {
    const c = chain([{ block: 1_150, to: A, amount: 3n }], 1_299, true);
    const idx = createPodClaims({ rpc: "", wide: c.wide, narrow: c.narrow, fromBlock: FROM, paceMs: 0 });
    await idx.catchUp();
    expect(idx.wallet(A)?.total).toBe("3");
    expect(c.asked.filter((q) => q.node === "narrow").map((q) => q.to - q.from + 1)).toEqual([100, 100, 100]);
    expect(idx.status().readTo).toBe(1_299);
  });

  it("keeps its place: a restart resumes and never counts a claim twice", async () => {
    const file = storeFile();
    const c = chain([{ block: 1_500, to: A, amount: 7n }], 2_000);
    await createPodClaims({
      rpc: "",
      wide: c.wide,
      narrow: c.narrow,
      fromBlock: FROM,
      store: file,
      paceMs: 0,
    }).catchUp();
    const again = createPodClaims({ rpc: "", wide: c.wide, narrow: c.narrow, fromBlock: FROM, store: file, paceMs: 0 });
    expect(await again.catchUp()).toBe(0);
    expect(again.wallet(A)).toMatchObject({ total: "7", count: 1 });
  });
});

describe("the lamp route", () => {
  it("says the level, the FAB, the latest claims and whether the index has caught up, to any origin", async () => {
    const c = chain([{ block: 1_010, to: A, amount: 250n * FAB_UNIT }], 1_200);
    const idx = createPodClaims({ rpc: "", wide: c.wide, narrow: c.narrow, fromBlock: FROM, paceMs: 0 });
    await idx.catchUp();
    const app = withLamp(new Hono(), idx);
    const res = await app.request(`/api/lamp/${A}`, { headers: { origin: "https://dweb.example" } });
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(await res.json()).toMatchObject({
      ok: true,
      fab: "250",
      level: 3,
      claims: 1,
      readTo: 1_200,
      caughtUp: true,
    });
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
    const idx = createPodClaims({ rpc: "", wide: c.wide, narrow: c.narrow, fromBlock: FROM, paceMs: 0 });
    await idx.catchUp(1);
    const app = withLamp(new Hono(), idx);
    expect(await (await app.request(`/api/lamp/${A}`)).json()).toMatchObject({ caughtUp: false });
  });
});
