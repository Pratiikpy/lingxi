/**
 * Founder eggs on the server (plan 47, A3): the index of FounderEggs' events, the founders' wall at /api/founders, and
 * the snapshot that may seed the index. The chain here is a fake that answers as X Layer's public nodes do (at most 100
 * blocks a log query); the fork test (founders.fork.test.ts) runs the same code against the real contracts.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { type Address, toEventSelector } from "viem";
import { type FounderSale, founderEggsAbi } from "@lingxi/chain";
import {
  FOUNDER_CONFIRMATIONS,
  FOUNDER_EVENTS,
  type FounderLog,
  type FounderLogsClient,
  type FounderTotals,
  createFounderIndex,
  shortWallet,
} from "../src/founders";
import { withFounders } from "../src/routes/founders";
import { READ_LIMITS, withReadLimits } from "../src/readLimits";
import { type SnapshotMeta, snapshotFits } from "../src/snapshot";

const EGGS = "0x00000000000000000000000000000000000e6650" as Address;
const ALICE = "0x0000000000000000000000000000000000000a1c";
const BOB = "0x0000000000000000000000000000000000000b0b";
const TREASURY = "0x83240ae16af4c76637d51ab0ef2a42a8df776361";
const tx = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;
const PRICE = 100_000_000_000_000_000n;

type Ev = { block: number; eventName: string; args: Record<string, unknown>; removed?: boolean; address?: string };

/** A sale on chain: two eggs bought by Alice, one by Bob on the holders' day, two given; Alice hatches egg 1, Bob crowns. */
const SALE: Ev[] = [
  { block: 1_010, eventName: "Bought", args: { buyer: ALICE, firstEgg: 1n, quantity: 2n, paid: 2n * PRICE, way: 0 } },
  { block: 1_150, eventName: "Bought", args: { buyer: BOB, firstEgg: 3n, quantity: 1n, paid: PRICE, way: 2 } },
  { block: 1_151, eventName: "Gifted", args: { to: BOB, firstEgg: 4n, quantity: 2n } },
  { block: 1_300, eventName: "Founded", args: { eggId: 1n, petId: 41n, owner: ALICE, hatched: true } },
  { block: 1_420, eventName: "Founded", args: { eggId: 4n, petId: 7n, owner: BOB, hatched: false } },
  { block: 1_500, eventName: "Withdrawn", args: { to: TREASURY, amount: 3n * PRICE } },
];

function fakeChain(events: Ev[], head: number, totals?: Partial<FounderTotals>) {
  const calls: Array<[number, number]> = [];
  let h = head;
  const client: FounderLogsClient = {
    getBlockNumber: async () => BigInt(h),
    getLogs: async ({ fromBlock, toBlock }) => {
      calls.push([Number(fromBlock), Number(toBlock)]);
      if (toBlock - fromBlock >= 100n) throw new Error("block range greater than 100 max");
      return events
        .filter((e) => e.block >= Number(fromBlock) && e.block <= Number(toBlock))
        .map(
          (e, i): FounderLog => ({
            eventName: e.eventName,
            args: e.args,
            address: e.address ?? EGGS,
            blockNumber: BigInt(e.block),
            transactionHash: tx(e.block),
            logIndex: i,
            ...(e.removed ? { removed: true } : {}),
          }),
        );
    },
    getBlock: async ({ blockNumber }) => ({ timestamp: 1_790_000_000n + blockNumber }),
  };
  /** the contract's own counts at a block: what its events up to it add up to, unless the test says otherwise */
  const totalsAt = async (block: bigint): Promise<FounderTotals> => {
    const t: FounderTotals = { sold: 0n, gifted: 0n, used: 0n, received: 0n, withdrawn: 0n };
    for (const e of events) {
      if (BigInt(e.block) > block || e.removed || (e.address && e.address !== EGGS)) continue;
      const a = e.args as Record<string, bigint>;
      if (e.eventName === "Bought") {
        t.sold += a.quantity!;
        t.received += a.paid!;
      } else if (e.eventName === "Gifted") t.gifted += a.quantity!;
      else if (e.eventName === "Founded") t.used += 1n;
      else if (e.eventName === "Withdrawn") t.withdrawn += a.amount!;
    }
    return { ...t, ...totals };
  };
  return { client, totalsAt, calls, setHead: (n: number) => (h = n) };
}

describe("the founder index (plan 47, A3)", () => {
  it("reads the events exactly as FounderEggs declares them", () => {
    const declared = founderEggsAbi.filter((x) => x.type === "event").map((x) => toEventSelector(x as never));
    for (const e of FOUNDER_EVENTS) expect(declared, e.name).toContain(toEventSelector(e));
  });

  it("indexes purchases, gifts, founders and withdrawals in windows of at most 100 blocks, behind the head", async () => {
    const chain = fakeChain(SALE, 1_600);
    const index = createFounderIndex({
      rpc: "",
      eggs: EGGS,
      fromBlock: 1_000,
      client: chain.client,
      totalsAt: chain.totalsAt,
      paceMs: 0,
    });
    await index.catchUp();
    expect(chain.calls.every(([a, b]) => b - a < 100)).toBe(true);
    // nothing nearer the head than the confirmations is read
    expect(index.head()).toBe(1_600 - FOUNDER_CONFIRMATIONS);
    expect(index.totals()).toEqual({
      sold: 3,
      gifted: 2,
      made: 2,
      received: (3n * PRICE).toString(),
      withdrawn: (3n * PRICE).toString(),
    });
    expect(index.founders()).toEqual([
      {
        number: 1,
        petId: "41",
        owner: ALICE,
        hatched: true,
        tx: tx(1_300),
        block: 1_300,
        at: 1_790_001_300,
        egg: { way: "public", to: ALICE, tx: tx(1_010), block: 1_010 },
      },
      {
        number: 4,
        petId: "7",
        owner: BOB,
        hatched: false,
        tx: tx(1_420),
        block: 1_420,
        at: 1_790_001_420,
        egg: { way: "gift", to: BOB, tx: tx(1_151), block: 1_151 },
      },
    ]);
    expect([index.numberOf("41"), index.numberOf("7"), index.numberOf("8")]).toEqual([1, 4, 0]);
  });

  it("an event inside the last confirmations is read only once it is that deep", async () => {
    const chain = fakeChain(SALE, 1_310);
    const index = createFounderIndex({
      rpc: "",
      eggs: EGGS,
      fromBlock: 1_000,
      client: chain.client,
      totalsAt: chain.totalsAt,
      paceMs: 0,
    });
    await index.catchUp();
    expect(index.numberOf("41")).toBe(0);
    chain.setHead(1_320);
    await index.catchUp();
    expect(index.numberOf("41")).toBe(1);
  });

  it("leaves out a removed log, another contract's, a malformed one and a repeat", async () => {
    const odd: Ev[] = [
      ...SALE.slice(0, 1),
      { ...SALE[3]!, removed: true },
      { ...SALE[4]!, address: "0x00000000000000000000000000000000000bad00" },
      { block: 1_430, eventName: "Founded", args: { eggId: 0n, petId: 9n, owner: BOB, hatched: true } },
      { block: 1_431, eventName: "Bought", args: { buyer: "nobody", firstEgg: 9n, quantity: 1n, paid: 1n, way: 0 } },
      { block: 1_432, eventName: "Bought", args: { buyer: BOB, firstEgg: 9n, quantity: 1n, paid: 1n, way: 7 } },
    ];
    const chain = fakeChain(odd, 1_600, { sold: 2n, gifted: 0n, used: 0n, received: 2n * PRICE, withdrawn: 0n });
    const index = createFounderIndex({
      rpc: "",
      eggs: EGGS,
      fromBlock: 1_000,
      client: chain.client,
      totalsAt: chain.totalsAt,
      paceMs: 0,
    });
    await index.catchUp();
    expect(index.founders()).toEqual([]);
    expect(index.totals()).toMatchObject({ sold: 2, gifted: 0, made: 0 });
  });

  it("when its totals are not the contract's (a reorg past the confirmations), it reads again from the deploy block", async () => {
    // the chain says one more egg was sold than the events the index saw
    const chain = fakeChain(SALE, 1_600, { sold: 4n });
    const index = createFounderIndex({
      rpc: "",
      eggs: EGGS,
      fromBlock: 1_000,
      client: chain.client,
      totalsAt: chain.totalsAt,
      paceMs: 0,
    });
    await index.catchUp();
    expect(index.head()).toBe(999);
    expect(index.founders()).toEqual([]);
    // read again, the chain and the index agree once more
    const fixed = fakeChain(SALE, 1_600);
    const again = createFounderIndex({
      rpc: "",
      eggs: EGGS,
      fromBlock: 1_000,
      client: fixed.client,
      totalsAt: fixed.totalsAt,
      paceMs: 0,
    });
    await again.catchUp();
    expect(again.founders()).toHaveLength(2);
  });

  it("an unreadable total keeps what was read, to be checked next time", async () => {
    const chain = fakeChain(SALE, 1_600);
    const index = createFounderIndex({
      rpc: "",
      eggs: EGGS,
      fromBlock: 1_000,
      client: chain.client,
      totalsAt: async () => Promise.reject(new Error("rpc")),
      paceMs: 0,
    });
    await index.catchUp();
    expect(index.founders()).toHaveLength(2);
  });

  it("resumes from its file, and starts again for a file kept for another contract or another start", async () => {
    const store = join(mkdtempSync(join(tmpdir(), "founders-")), "founders.json");
    const chain = fakeChain(SALE, 1_600);
    const first = createFounderIndex({
      rpc: "",
      eggs: EGGS,
      fromBlock: 1_000,
      store,
      client: chain.client,
      totalsAt: chain.totalsAt,
      paceMs: 0,
    });
    await first.catchUp();
    chain.calls.length = 0;
    const resumed = createFounderIndex({
      rpc: "",
      eggs: EGGS,
      fromBlock: 1_000,
      store,
      client: chain.client,
      totalsAt: chain.totalsAt,
      paceMs: 0,
    });
    expect(resumed.founders()).toHaveLength(2);
    expect(resumed.numberOf("7")).toBe(4);
    await resumed.catchUp();
    expect(chain.calls).toEqual([]);
    const other = createFounderIndex({
      rpc: "",
      eggs: "0x00000000000000000000000000000000000e6651",
      fromBlock: 1_000,
      store,
      client: chain.client,
      totalsAt: chain.totalsAt,
      paceMs: 0,
    });
    expect(other.founders()).toEqual([]);
    expect(other.head()).toBe(999);
    const later = createFounderIndex({
      rpc: "",
      eggs: EGGS,
      fromBlock: 1_200,
      store,
      client: chain.client,
      totalsAt: chain.totalsAt,
      paceMs: 0,
    });
    expect(later.head()).toBe(1_199);
    // a damaged file starts again too
    writeFileSync(store, "{not json");
    writeFileSync(`${store}.bak`, "{not json");
    const damaged = createFounderIndex({
      rpc: "",
      eggs: EGGS,
      fromBlock: 1_000,
      store,
      client: chain.client,
      totalsAt: chain.totalsAt,
      paceMs: 0,
    });
    expect(damaged.founders()).toEqual([]);
  });
});

const sale: FounderSale = {
  price: PRICE,
  supply: 419,
  reserve: 19,
  perWallet: 2,
  sold: 3,
  gifted: 2,
  used: 2,
  left: 397,
  opens: 1_790_000_000,
  holderEnds: 1_790_086_400,
  closes: 1_791_209_600,
  phase: "open",
};

async function walked() {
  const chain = fakeChain(SALE, 1_600);
  const index = createFounderIndex({
    rpc: "",
    eggs: EGGS,
    fromBlock: 1_000,
    client: chain.client,
    totalsAt: chain.totalsAt,
    paceMs: 0,
  });
  await index.catchUp();
  return index;
}

describe("the founders' wall, GET /api/founders (plan 47, A3)", () => {
  it("before the contract is deployed: the same shape, empty, so a page never errors", async () => {
    const app = withFounders(new Hono(), { contract: null, index: null, sale: async () => null });
    const r = await app.request("/api/founders");
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, contract: null, indexedTo: null, sale: null, founders: [] });
  });

  it("serves the sale from the chain and every founder with its name, line, time, transaction and egg", async () => {
    const index = await walked();
    const app = withFounders(new Hono(), {
      contract: EGGS,
      index,
      sale: async () => sale,
      nameOf: async (id) => (id === "41" ? "Mochi" : "Pip"),
      lineOf: async (id) => (id === "41" ? 0 : 2),
    });
    const r = await app.request("/api/founders");
    expect(r.headers.get("cache-control")).toBe("public, max-age=30");
    expect(await r.json()).toEqual({
      ok: true,
      contract: EGGS,
      indexedTo: 1_580,
      sale: { ...sale, price: "100000000000000000" },
      founders: [
        {
          number: 1,
          petId: "41",
          name: "Mochi",
          line: "gentle",
          at: 1_790_001_300,
          block: 1_300,
          tx: tx(1_300),
          hatched: true,
          owner: shortWallet(ALICE),
          egg: { way: "public", tx: tx(1_010) },
        },
        {
          number: 4,
          petId: "7",
          name: "Pip",
          line: "curious",
          at: 1_790_001_420,
          block: 1_420,
          tx: tx(1_420),
          hatched: false,
          owner: shortWallet(BOB),
          egg: { way: "gift", tx: tx(1_151) },
        },
      ],
    });
    // no wallet is served whole
    expect(shortWallet(ALICE)).toBe("0x0000…0a1C");
  });

  it("names and lines are read once and remembered; the sale is read again only after a while", async () => {
    const index = await walked();
    let t = 1_000_000;
    let saleReads = 0;
    let nameReads = 0;
    let lineReads = 0;
    const app = withFounders(new Hono(), {
      contract: EGGS,
      index,
      sale: async () => (saleReads++, sale),
      nameOf: async () => (nameReads++, "Mochi"),
      lineOf: async () => (lineReads++, 1),
      now: () => t,
    });
    await Promise.all([app.request("/api/founders"), app.request("/api/founders")]);
    await app.request("/api/founders");
    expect([saleReads, nameReads, lineReads]).toEqual([1, 2, 2]);
    t += 16_000;
    await app.request("/api/founders");
    expect(saleReads).toBe(2);
    expect(lineReads).toBe(2);
  });

  it("a chain that stops answering keeps the last sale read; with none read the sale is null, the wall still served", async () => {
    const index = await walked();
    let t = 1_000_000;
    let down = true;
    const app = withFounders(new Hono(), {
      contract: EGGS,
      index,
      sale: async () => {
        if (down) throw new Error("rpc");
        return sale;
      },
      nameOf: async () => Promise.reject(new Error("rpc")),
      lineOf: async () => Promise.reject(new Error("rpc")),
      now: () => t,
    });
    const first = (await (await app.request("/api/founders")).json()) as {
      sale: unknown;
      founders: Array<{ name: string; line: string | null }>;
    };
    expect(first.sale).toBeNull();
    expect(first.founders.map((f) => [f.name, f.line])).toEqual([
      ["", null],
      ["", null],
    ]);
    down = false;
    t += 16_000;
    expect(((await (await app.request("/api/founders")).json()) as { sale: { sold: number } }).sale.sold).toBe(3);
    down = true;
    t += 16_000;
    expect(((await (await app.request("/api/founders")).json()) as { sale: { sold: number } }).sale.sold).toBe(3);
  });

  it("is limited per caller like the tree: busy past its reads a minute, another caller unaffected", async () => {
    const app = withReadLimits(new Hono());
    withFounders(app, { contract: null, index: null, sale: async () => null });
    const limit = READ_LIMITS.find(([re]) => re.test("/api/founders"))![1];
    expect(limit).toBe(READ_LIMITS.find(([re]) => re.test("/api/tree"))![1]);
    const get = (ip: string) => app.request("/api/founders", { headers: { "cf-connecting-ip": ip } });
    for (let i = 0; i < limit; i++)
      expect(((await (await get("198.51.100.9")).json()) as { ok: boolean }).ok).toBe(true);
    expect(await (await get("198.51.100.9")).json()).toEqual({ ok: false, reason: "busy" });
    expect(((await (await get("198.51.100.10")).json()) as { ok: boolean }).ok).toBe(true);
  });
});

describe("the founder index starts from the snapshot only where it fits", () => {
  const meta: SnapshotMeta = {
    takenAt: "2026-12-20T00:00:00Z",
    block: 78_000_000,
    registry: { address: "0x103d7252eb6b2fec22b3f65a6bb605945f280e99", fromBlock: 75_968_151 },
    processor: null,
    markets: [],
    founders: { address: EGGS.toLowerCase(), fromBlock: 77_700_000 },
  };
  it("the same contract from the same block, and nothing else", () => {
    expect(
      snapshotFits(meta, "founders", {
        founders: { address: EGGS.toUpperCase().replace("0X", "0x"), fromBlock: 77_700_000 },
      }),
    ).toBe(true);
    expect(snapshotFits(meta, "founders", { founders: { address: EGGS, fromBlock: 77_700_001 } })).toBe(false);
    expect(snapshotFits(meta, "founders", { founders: { address: ALICE, fromBlock: 77_700_000 } })).toBe(false);
    expect(snapshotFits(meta, "founders", {})).toBe(false);
    // a snapshot taken before the eggs were deployed holds no founders
    expect(
      snapshotFits({ ...meta, founders: null }, "founders", { founders: { address: EGGS, fromBlock: 77_700_000 } }),
    ).toBe(false);
  });
});
