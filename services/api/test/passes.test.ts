/**
 * The season pass and the growing-up keepsakes on the server (plan 47, A4 and A5): the pass's home pieces placed and
 * shown only while held, the courtyard a visitor is shown only when the chain says the host holds that season's pass,
 * the courtyard's dress travelling with the home, the numbers page's counts, and the agent read's keepsakes. The chain
 * here is a fake; passes.fork.test.ts runs the same code against the real contracts on a fork.
 */
import { createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import type { Address, PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { SEASON_DECOR } from "@lingxi/art";
import { type PassSeason, playerIdFor } from "@lingxi/chain";
import { DECOR, DECOR_BY_ID } from "@lingxi/world";
import { COURTYARD_SPACES, cleanPlaced, createDecorStore } from "../src/decor";
import { type HomeChain, createHomes, homeLinkMessage, visible } from "../src/homes";
import { LiveRooms, attachLive } from "../src/live";
import {
  SEASON_HOME_PIECES,
  courtyardShown,
  createKeepsakeTally,
  isChainPiece,
  passSeason,
  seasonPiecesHeld,
  seasonsHeld,
} from "../src/passes";
import { createSalesCounter, readNumbers } from "../src/numbers";
import { withAgentApi } from "../src/agentApi";
import { createAgentStore } from "../src/agents";
import { createSeasonStore } from "../src/season";
import { RateLimiter } from "../src/limit";
import { handleMcp } from "../src/mcp";

/** pieces anyone may place, with no chain rule */
const FREE = DECOR.filter((d) => !d.chain && !d.gift && !d.commission).map((d) => d.id);
const alice = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
const bob = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");
const KEY = "a".repeat(32);
const MINE = playerIdFor(KEY);
const PASS = "0x00000000000000000000000000000000005ea501" as Address;
const MARKET = "0x00000000000000000000000000000000000b2e00" as Address;
const KEEPS = "0x0000000000000000000000000000000000cee900" as Address;
const SEASON_ITEMS = {
  blossom: { "blossom-wreath": 41, "petal-nose": 42, pinwheel: 43, "blossom-vase": 44, "wind-chime": 45 },
  lantern: { "lantern-hat": 46, "firefly-blush": 47, "rabbit-lantern": 48, "lantern-string": 49, "riddle-stand": 50 },
};

describe("the season pass's home pieces (plan 47, A4)", () => {
  it("are the art's eight home pieces, items on X Layer like the shop's, and none of the game's own", () => {
    expect([...SEASON_HOME_PIECES].sort()).toEqual(SEASON_DECOR.map((d) => d.id).sort());
    expect([...SEASON_HOME_PIECES].sort()).toEqual([
      "blossom-vase",
      "haystack",
      "lantern-string",
      "little-sled",
      "riddle-stand",
      "scarecrow",
      "snow-lantern",
      "wind-chime",
    ]);
    for (const id of SEASON_HOME_PIECES) {
      expect(isChainPiece(id), id).toBe(true);
      expect(DECOR_BY_ID[id], `${id} is not one of the game's own pieces`).toBeUndefined();
    }
    // the deployment's home pieces (Blossom and Lantern here) are the art's for those seasons
    expect(
      Object.values(SEASON_ITEMS)
        .flatMap((s) => Object.keys(s))
        .filter((id) => SEASON_HOME_PIECES.has(id))
        .sort(),
    ).toEqual(
      SEASON_DECOR.filter((d) => d.set === "blossom-watcher" || d.set === "lantern-bearer")
        .map((d) => d.id)
        .sort(),
    );
    expect(isChainPiece("star-lamp")).toBe(true);
    expect(isChainPiece("fern")).toBe(false);
  });

  it("a home may hold them, each once, and keeps them across a restart", () => {
    expect(cleanPlaced([{ id: "lantern-string", x: 40, y: 90 }])).toEqual([{ id: "lantern-string", x: 40, y: 90 }]);
    expect(
      cleanPlaced([
        { id: "wind-chime", x: 40, y: 90 },
        { id: "wind-chime", x: 50, y: 90 },
      ]),
    ).toBeNull();
    // a wearable is not a home piece
    expect(cleanPlaced([{ id: "lantern-hat", x: 40, y: 90 }])).toBeNull();
    const file = join(mkdtempSync(join(tmpdir(), "passdecor-")), "home-decor.json");
    const placed = [
      { id: "fern", x: 20, y: 90 },
      { id: "blossom-vase", x: 30, y: 90 },
      { id: "riddle-stand", x: 60, y: 100 },
    ];
    const s = createDecorStore(file);
    expect(s.set(MINE, KEY, placed)).toEqual(placed);
    expect(s.get(MINE)).toEqual(placed);
    return new Promise<void>((done) =>
      setTimeout(() => {
        expect(createDecorStore(file).get(MINE)).toEqual(placed);
        done();
      }, 2_300),
    );
  });

  it("visitors see them only while a linked wallet holds them; the home's capacity is unchanged", () => {
    const placed = [
      { id: "fern", x: 20, y: 90 },
      { id: "blossom-vase", x: 30, y: 90 },
      { id: "lantern-string", x: 60, y: 100 },
    ];
    expect(visible(placed, { capacity: 12, held: [] }).map((p) => p.id)).toEqual(["fern"]);
    expect(visible(placed, { capacity: 12, held: ["blossom-vase"] }).map((p) => p.id)).toEqual([
      "fern",
      "blossom-vase",
    ]);
    expect(visible(placed, { capacity: 2, held: ["blossom-vase", "lantern-string"] })).toHaveLength(2);
  });
});

describe("the courtyard's own pieces (plan 47, A4)", () => {
  const eight = FREE.slice(0, 8);

  it("are placed as the home's are: known pieces, each once, inside the room, at most eight whatever the room packs", () => {
    expect(COURTYARD_SPACES).toBe(8);
    for (const id of eight) expect(DECOR_BY_ID[id], id).toBeDefined();
    const s = createDecorStore();
    const full = eight.map((id, i) => ({ id, x: 10 + i * 10, y: 90 }));
    expect(s.set(MINE, KEY, [], undefined, full)).toEqual([]);
    expect(s.courtyardPlaced(MINE)).toEqual(full);
    expect(s.set(MINE, KEY, [], undefined, [...full, { id: FREE[8]!, x: 1, y: 1 }]), "a ninth").toBe(false);
    expect(
      s.set(MINE, KEY, [], undefined, [
        { id: "fern", x: 1, y: 1 },
        { id: "fern", x: 2, y: 2 },
      ]),
    ).toBe(false);
    expect(s.set(MINE, KEY, [], undefined, [{ id: "lantern-hat", x: 1, y: 1 }]), "a wearable").toBe(false);
    expect(s.set(MINE, KEY, [], undefined, { id: "fern" })).toBe(false);
    expect(s.courtyardPlaced(MINE), "a refusal changes nothing").toEqual(full);
    // clamped into the same room bounds as the home's pieces
    expect(s.set(MINE, KEY, [], undefined, [{ id: "wind-chime", x: -900, y: 9999 }])).toEqual([]);
    expect(s.courtyardPlaced(MINE)).toEqual(cleanPlaced([{ id: "wind-chime", x: -900, y: 9999 }]));
    // left out, the layout is kept; only the home's key may change it
    expect(s.set(MINE, KEY, [{ id: "fern", x: 20, y: 90 }])).toBeTruthy();
    expect(s.courtyardPlaced(MINE)).toHaveLength(1);
    expect(s.set(MINE, "b".repeat(32), [], undefined, [])).toBe(false);
    expect(s.courtyardPlaced(MINE)).toHaveLength(1);
  });

  it("are kept with the home across a restart, and a home with only courtyard pieces is kept", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "yardpieces-")), "home-decor.json");
    const s = createDecorStore(file);
    const yard = [
      { id: "blossom-vase", x: 30, y: 90 },
      { id: "fern", x: 60, y: 100 },
    ];
    expect(s.set(MINE, KEY, [], undefined, yard)).toEqual([]);
    expect(s.holds(MINE)).toBe(true);
    await new Promise((r) => setTimeout(r, 2_300));
    const again = createDecorStore(file);
    expect(again.courtyardPlaced(MINE)).toEqual(yard);
    expect(again.get(MINE)).toEqual([]);
  });
});

describe("the courtyard's dress travels with the home (plan 47, A4)", () => {
  it("is set with the pieces, kept when not named, taken away with null, refused when not a season", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "yard-")), "home-decor.json");
    const s = createDecorStore(file);
    expect(s.courtyard(MINE)).toBeNull();
    // a home with no pieces yet is kept once it has a dress
    expect(s.set(MINE, KEY, [], "lantern")).toEqual([]);
    expect(s.holds(MINE)).toBe(true);
    expect(s.courtyard(MINE)).toBe("lantern");
    expect(s.set(MINE, KEY, [{ id: "fern", x: 20, y: 90 }])).toBeTruthy();
    expect(s.courtyard(MINE), "a message without a dress keeps the one chosen").toBe("lantern");
    expect(s.set(MINE, KEY, [], "winter")).toBe(false);
    expect(s.set(MINE, KEY, [], 3)).toBe(false);
    expect(s.courtyard(MINE)).toBe("lantern");
    expect(s.set(MINE, "b".repeat(32), [], "blossom"), "only with the home's key").toBe(false);
    expect(s.set(MINE, KEY, [], "blossom")).toEqual([]);
    await new Promise((r) => setTimeout(r, 2_300));
    expect(createDecorStore(file).courtyard(MINE), "kept across a restart").toBe("blossom");
    expect(s.set(MINE, KEY, [], null)).toEqual([]);
    expect(s.courtyard(MINE)).toBeNull();
  });

  it("a visitor is shown the chosen dress only while its pass is held, else the first pass held, else none", () => {
    expect(courtyardShown("lantern", ["blossom", "lantern"])).toBe("lantern");
    expect(courtyardShown("lantern", ["blossom"])).toBe("blossom");
    expect(courtyardShown(null, ["lantern"])).toBe("lantern");
    expect(courtyardShown("blossom", [])).toBeNull();
    expect(courtyardShown(null, [])).toBeNull();
    expect([passSeason("frost"), passSeason("summer"), passSeason(1), passSeason(null)]).toEqual([
      "frost",
      null,
      null,
      null,
    ]);
  });
});

/** A chain where the test says which wallet holds which pass and which pieces, and reads can be made to fail. */
function fakeHomeChain() {
  const state = {
    passes: {} as Record<string, PassSeason[]>,
    pieces: {} as Record<string, string[]>,
    down: false,
    reads: 0,
  };
  const guard = () => {
    state.reads++;
    if (state.down) throw new Error("rpc");
  };
  const chain: HomeChain = {
    roomPacks: async () => (guard(), 0),
    piecesHeld: async (ws) => (guard(), [...new Set(ws.flatMap((w) => state.pieces[w] ?? []))]),
    ownerOf: async () => (guard(), alice.address),
    nameColour: async () => 0,
    passesHeld: async (ws) => (guard(), [...new Set(ws.flatMap((w) => state.passes[w] ?? []))]),
  };
  return { state, chain };
}

describe("a home's passes, read from the chain (plan 47, A4)", () => {
  it("the view names the seasons a linked wallet's pass holds, cached and kept through an outage like the pieces", async () => {
    const { state, chain } = fakeHomeChain();
    let t = 1_000;
    const homes = createHomes({ chain, now: () => t });
    expect((await homes.view("home9001")).passes, "no wallet linked").toEqual([]);
    await homes.link("home9001", alice.address, await alice.signMessage({ message: homeLinkMessage("home9001") }));
    state.passes[alice.address] = ["lantern"];
    state.pieces[alice.address] = ["lantern-string", "lantern-hat", "star-lamp"];
    // the wearable is not a home piece; the season home piece and the shop's piece are
    expect(await homes.view("home9001")).toEqual({
      capacity: 12,
      held: ["lantern-string", "star-lamp"],
      passes: ["lantern"],
    });
    state.passes[alice.address] = [];
    const reads = state.reads;
    t += 10_000;
    expect((await homes.view("home9001")).passes, "cached a minute").toEqual(["lantern"]);
    expect(state.reads).toBe(reads);
    state.down = true;
    t += 61_000;
    expect((await homes.view("home9001")).passes, "the last good reading stands").toEqual(["lantern"]);
    state.down = false;
    t += 61_000;
    expect((await homes.view("home9001")).passes).toEqual([]);
  });

  it("before the pass is deployed every home holds none", async () => {
    const { state, chain } = fakeHomeChain();
    delete (chain as Partial<HomeChain>).passesHeld;
    state.passes[alice.address] = ["blossom"];
    const homes = createHomes({ chain });
    await homes.link("home9002", alice.address, await alice.signMessage({ message: homeLinkMessage("home9002") }));
    expect((await homes.view("home9002")).passes).toEqual([]);
  });
});

describe("the courtyard in a visited home (plan 47, A4)", () => {
  const { state, chain } = fakeHomeChain();
  const rooms = new LiveRooms(createDecorStore(), createHomes({ chain, freshMs: 0 }));
  const http = createServer();
  let port = 0;
  beforeAll(async () => {
    attachLive(http, rooms, ["http://ok.test"]);
    await new Promise<void>((r) => http.listen(0, r));
    port = (http.address() as AddressInfo).port;
  });
  afterAll(() => http.close());
  const connect = (): Promise<{
    ws: WebSocket;
    next: (t: string, timeout?: number) => Promise<Record<string, unknown>>;
  }> =>
    new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/live`, { headers: { origin: "http://ok.test" } });
      const inbox: Array<Record<string, unknown>> = [];
      const waiters: Array<{ t: string; r: (m: Record<string, unknown>) => void }> = [];
      ws.on("message", (raw) => {
        const m = JSON.parse(raw.toString()) as Record<string, unknown>;
        const w = waiters.findIndex((x) => x.t === m.t);
        if (w >= 0) waiters.splice(w, 1)[0]!.r(m);
        else inbox.push(m);
      });
      const next = (t: string, timeout = 2000) =>
        new Promise<Record<string, unknown>>((res, rej) => {
          const i = inbox.findIndex((m) => m.t === t);
          if (i >= 0) return res(inbox.splice(i, 1)[0]!);
          const w = { t, r: (m: Record<string, unknown>) => (clearTimeout(timer), res(m)) };
          const timer = setTimeout(() => (waiters.splice(waiters.indexOf(w), 1), rej(new Error(`no ${t}`))), timeout);
          waiters.push(w);
        });
      ws.on("open", () => resolve({ ws, next }));
      ws.on("error", reject);
    });
  const send = (p: { ws: WebSocket }, m: unknown) => p.ws.send(JSON.stringify(m));
  const keyOf = (who: string) => createHash("md5").update(who).digest("hex");
  const idOf = (who: string) => playerIdFor(keyOf(who));
  const hello = (who: string, space: string) => ({
    t: "hello",
    id: idOf(who),
    key: keyOf(who),
    name: "Pip",
    line: "gentle",
    stage: "child",
    mood: 2,
    space,
  });

  it("a host's dress and pass pieces reach a visitor only through a linked wallet that holds the pass", async () => {
    const host = await connect();
    send(host, hello("yardhost1", `home:${idOf("yardhost1")}`));
    await host.next("room");
    // an empty home, before anything is placed
    expect(await host.next("decor")).toMatchObject({ placed: [], courtyard: null });
    const placed = [
      { id: "fern", x: 20, y: 90 },
      { id: "lantern-string", x: 40, y: 90 },
    ];
    const yard = [
      { id: "fern", x: 30, y: 100 },
      { id: "wind-chime", x: 60, y: 80 },
      { id: "lantern-string", x: 90, y: 90 },
    ];
    // the host chooses the lantern dress, places the pass's string of lanterns at home and three pieces in the
    // courtyard, holding nothing on chain yet: no courtyard, so none of its pieces, reach anyone
    send(host, { t: "decor", key: keyOf("yardhost1"), placed, courtyard: "lantern", courtyardPlaced: yard });
    expect(await host.next("decor")).toEqual({
      t: "decor",
      owner: idOf("yardhost1"),
      placed: [{ id: "fern", x: 20, y: 90 }],
      courtyard: null,
      courtyardPlaced: [],
    });
    const visitor = await connect();
    send(visitor, hello("yardguest1", `home:${idOf("yardhost1")}`));
    await visitor.next("room");
    expect(await visitor.next("decor")).toMatchObject({ placed: [{ id: "fern" }], courtyard: null });

    // a wallet holding the Blossom pass only is linked: a courtyard opens, in Blossom, the chosen Lantern not held
    state.passes[bob.address] = ["blossom"];
    send(host, {
      t: "link",
      key: keyOf("yardhost1"),
      wallet: bob.address,
      signature: await bob.signMessage({ message: homeLinkMessage(idOf("yardhost1")) }),
    });
    await host.next("linked");
    // the courtyard's own free piece shows; its pass pieces only as their items are held (none by this wallet)
    expect(await visitor.next("decor")).toMatchObject({
      placed: [{ id: "fern" }],
      courtyard: "blossom",
      courtyardPlaced: [{ id: "fern", x: 30, y: 100 }],
    });
    send(host, { t: "unlink", key: keyOf("yardhost1"), wallet: bob.address });
    await host.next("linked");
    expect(await visitor.next("decor")).toMatchObject({ courtyard: null, courtyardPlaced: [] });

    // a wallet holding the Lantern pass and its pieces: the chosen dress and the string of lanterns show
    state.passes[alice.address] = ["blossom", "lantern"];
    state.pieces[alice.address] = ["lantern-string", "lantern-hat"];
    send(host, {
      t: "link",
      key: keyOf("yardhost1"),
      wallet: alice.address,
      signature: await alice.signMessage({ message: homeLinkMessage(idOf("yardhost1")) }),
    });
    await host.next("linked");
    expect(await visitor.next("decor")).toEqual({
      t: "decor",
      owner: idOf("yardhost1"),
      placed,
      courtyard: "lantern",
      courtyardPlaced: [
        { id: "fern", x: 30, y: 100 },
        { id: "lantern-string", x: 90, y: 90 },
      ],
    });
    // a new choice travels with the next message, and a message without the courtyard's pieces keeps them
    send(host, { t: "decor", key: keyOf("yardhost1"), placed, courtyard: "blossom" });
    expect(await visitor.next("decor")).toMatchObject({
      courtyard: "blossom",
      courtyardPlaced: [{ id: "fern" }, { id: "lantern-string" }],
    });
    // the room takes two messages a second from one player: these are spaced as a player's would be
    const pace = () => new Promise((r) => setTimeout(r, 600));
    // a dress that is not a season, nine courtyard pieces, or a malformed list are refused, and change nothing
    await pace();
    send(host, { t: "decor", key: keyOf("yardhost1"), placed, courtyard: "summer" });
    expect(await host.next("decorRefused")).toEqual({ t: "decorRefused" });
    const nine = FREE.slice(0, 9).map((id) => ({
      id,
      x: 40,
      y: 90,
    }));
    await pace();
    send(host, { t: "decor", key: keyOf("yardhost1"), placed, courtyardPlaced: nine });
    expect(await host.next("decorRefused")).toEqual({ t: "decorRefused" });
    await pace();
    send(host, { t: "decor", key: keyOf("yardhost1"), placed, courtyardPlaced: [{ id: "throne", x: 1, y: 1 }] });
    expect(await host.next("decorRefused")).toEqual({ t: "decorRefused" });
    await pace();
    send(host, { t: "decor", key: keyOf("yardhost1"), placed, courtyardPlaced: "fern" });
    expect(await host.next("decorRefused")).toEqual({ t: "decorRefused" });
    // an empty list clears the courtyard
    await pace();
    send(host, { t: "decor", key: keyOf("yardhost1"), placed, courtyardPlaced: [] });
    expect(await visitor.next("decor")).toMatchObject({ courtyard: "blossom", courtyardPlaced: [] });
    for (const p of [host, visitor]) p.ws.close();
  });
});

/** A fake node answering the pass's, the market's and the keepsakes' reads. */
function fakePub(o: {
  editions?: Array<{ season: number; price: bigint; sold: number; items: bigint[] }>;
  passesOf?: Record<string, boolean[]>;
  balances?: Record<string, Record<string, bigint>>;
  keepsakeDays?: number[];
  made?: Record<string, bigint>;
  income?: Record<string, [bigint, bigint]>;
}) {
  const calls: string[] = [];
  const read = ({
    address,
    functionName,
    args,
  }: {
    address: string;
    functionName: string;
    args?: readonly unknown[];
  }) => {
    calls.push(functionName);
    if (functionName === "editions") return BigInt(o.editions?.length ?? 0);
    if (functionName === "edition") return o.editions![Number(args![0]) - 1];
    if (functionName === "passesOf") return o.passesOf?.[String(args![0])] ?? (o.editions ?? []).map(() => false);
    if (functionName === "balanceOfBatch") {
      const [accounts, ids] = args as [string[], bigint[]];
      return accounts.map((a, i) => o.balances?.[a]?.[String(ids[i])] ?? 0n);
    }
    if (functionName === "nextId") return BigInt((o.keepsakeDays?.length ?? 0) + 1);
    if (functionName === "page") return { day: o.keepsakeDays![Number(args![0]) - 1] };
    if (functionName === "price") return 50_000_000_000_000_000n;
    if (functionName === "made") return o.made?.[`${String(args![0])}:${String(args![1])}`] ?? 0n;
    if (functionName === "received") return o.income?.[address]?.[0] ?? 0n;
    if (functionName === "withdrawn") return o.income?.[address]?.[1] ?? 0n;
    if (functionName === "nextPetId") return 12n;
    if (functionName === "pet")
      return {
        processor: "0xf70d324Da8C1C4Cb0dE3FF147E53E7E9db543c4e",
        brainId: 1n,
        line: 0,
        brainBits: 8,
        day: 101,
        born: 1_794_700_000,
        checkedAt: 5,
        logHash: `0x${"11".repeat(32)}`,
        state: 0n,
        parentA: 0n,
        parentB: 0n,
      };
    if (functionName === "ownerOf") return alice.address;
    throw new Error(`unexpected read ${functionName}`);
  };
  const pub = {
    readContract: async (q: never) => read(q),
    multicall: async ({ contracts }: { contracts: never[] }) => contracts.map((q) => read(q)),
    getBlockNumber: async () => 5_000n,
  };
  return { pub: pub as unknown as PublicClient, calls };
}

const EDITIONS = [
  { season: 0, price: 100_000_000_000_000_000n, sold: 7, items: [41n, 42n, 43n, 44n, 45n] },
  { season: 1, price: 120_000_000_000_000_000n, sold: 2, items: [46n, 47n, 48n, 49n, 50n] },
];

describe("reading the passes from the chain (plan 47, A4)", () => {
  const d = { registry: "0x103d7252eb6b2fec22b3f65a6bb605945f280e99", outfitMarketV2: MARKET } as never;

  it("the seasons any linked wallet holds, in season order, from one editions read and one multicall", async () => {
    const { pub, calls } = fakePub({
      editions: EDITIONS,
      passesOf: { [alice.address]: [false, true], [bob.address]: [true, false] },
    });
    expect(
      await seasonsHeld(pub, { ...(d as object), seasonPass: PASS } as never, [alice.address, bob.address]),
    ).toEqual(["blossom", "lantern"]);
    expect(calls.filter((c) => c === "passesOf")).toHaveLength(2);
    expect(await seasonsHeld(pub, { ...(d as object), seasonPass: PASS } as never, [])).toEqual([]);
    expect(await seasonsHeld(pub, d, [alice.address]), "before the pass is deployed").toEqual([]);
  });

  it("which of the passes' pieces any linked wallet holds, by the deployment's item ids", async () => {
    const { pub } = fakePub({ balances: { [alice.address]: { "49": 1n, "46": 2n }, [bob.address]: { "44": 1n } } });
    const withPass = { ...(d as object), seasonPass: PASS, seasonItems: SEASON_ITEMS } as never;
    expect((await seasonPiecesHeld(pub, withPass, [alice.address, bob.address])).sort()).toEqual([
      "blossom-vase",
      "lantern-hat",
      "lantern-string",
    ]);
    expect(
      await seasonPiecesHeld(pub, { ...(d as object), seasonItems: SEASON_ITEMS } as never, [alice.address]),
    ).toEqual([]);
    expect(await seasonPiecesHeld(pub, withPass, [])).toEqual([]);
  });
});

describe("keepsakes made per day, from the contract (plan 47, A5)", () => {
  it("counts each day, and reads only the keepsakes made since the last count", async () => {
    const days = [30, 30, 100];
    const { pub, calls } = fakePub({ keepsakeDays: days });
    const tally = createKeepsakeTally(pub, KEEPS);
    expect(await tally.count()).toEqual({ 30: 2, 100: 1, 365: 0 });
    expect(calls.filter((c) => c === "page")).toHaveLength(3);
    days.push(365, 30);
    expect(await tally.count()).toEqual({ 30: 3, 100: 1, 365: 1 });
    expect(
      calls.filter((c) => c === "page"),
      "only the two new pages are read",
    ).toHaveLength(5);
  });
});

describe("the numbers page's passes and keepsakes (plan 47, A4 and A5)", () => {
  const base = (pub: PublicClient) => ({
    pub,
    counts: () => ({ hatched: 0, children: 0, saves: 0, savedSince: 0, hatchers: 0 }),
    petsIndexedTo: () => 0,
    sales: createSalesCounter({ rpc: "", markets: [], client: pub, paceMs: 0 }),
    explorer: "https://x",
  });

  it("passes sold per season and OKB in and out; keepsakes per day and OKB in and out; each from its contract", async () => {
    const { pub } = fakePub({
      editions: EDITIONS,
      keepsakeDays: [30, 100, 30],
      income: {
        [PASS]: [940_000_000_000_000_000n, 500_000_000_000_000_000n],
        [KEEPS]: [150_000_000_000_000_000n, 0n],
      },
    });
    const n = await readNumbers({
      ...base(pub),
      contracts: { registry: "0x103d7252eb6b2fec22b3f65a6bb605945f280e99", seasonPass: PASS, keepsakes: KEEPS },
      keepsakeTally: createKeepsakeTally(pub, KEEPS),
    });
    expect(n.passes).toEqual({
      seasons: [
        { season: "blossom", edition: 1, price: "100000000000000000", sold: 7 },
        { season: "lantern", edition: 2, price: "120000000000000000", sold: 2 },
      ],
      sold: 9,
      okbReceived: "940000000000000000",
      okbWithdrawn: "500000000000000000",
    });
    expect(n.keepsakes).toEqual({
      made: { 30: 2, 100: 1, 365: 0 },
      total: 3,
      okbReceived: "150000000000000000",
      okbWithdrawn: "0",
    });
    expect(n.contracts.seasonPass).toEqual({ address: PASS, url: `https://x/address/${PASS}` });
    expect(n.contracts.keepsakes).toEqual({ address: KEEPS, url: `https://x/address/${KEEPS}` });
  });

  it("null before each contract exists", async () => {
    const { pub } = fakePub({});
    const n = await readNumbers({
      ...base(pub),
      contracts: { registry: "0x103d7252eb6b2fec22b3f65a6bb605945f280e99" },
    });
    expect([n.passes, n.keepsakes]).toEqual([null, null]);
    expect(n.contracts.seasonPass).toBeUndefined();
  });
});

describe("a pet's keepsakes, as agents read it (plan 47, A5)", () => {
  const app = (deployment: object, pub: PublicClient) =>
    withAgentApi(new Hono(), {
      agents: createAgentStore(undefined, () => Date.UTC(2026, 11, 5)),
      seasons: createSeasonStore(undefined, () => Date.UTC(2026, 11, 5)),
      limiter: new RateLimiter(10_000, 60_000),
      chain: { pub, deployment: { registry: "0x103d7252eb6b2fec22b3f65a6bb605945f280e99", ...deployment } as never },
    });
  const read = async (a: Hono) =>
    (await (await a.request("/api/v1/pets/7")).json()) as { ok: boolean; keepsakes: unknown };

  it("each day made, with its token id; an empty list for a pet with none", async () => {
    const { pub } = fakePub({ made: { "7:30": 3n, "7:100": 9n } });
    expect(await read(app({ keepsakes: KEEPS }, pub))).toMatchObject({
      ok: true,
      keepsakes: [
        { day: 30, id: "3" },
        { day: 100, id: "9" },
      ],
    });
    expect(await read(app({ keepsakes: KEEPS }, fakePub({}).pub))).toMatchObject({ ok: true, keepsakes: [] });
  });

  it("null before the keepsakes are deployed", async () => {
    expect(await read(app({}, fakePub({ made: { "7:30": 3n } }).pub))).toMatchObject({ ok: true, keepsakes: null });
  });

  it("the MCP read says them in words and in its structured answer", async () => {
    const { pub } = fakePub({ made: { "7:30": 3n } });
    const r = (await handleMcp(
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "read_pet", arguments: { id: "7" } } },
      {
        chain: {
          pub,
          deployment: { registry: "0x103d7252eb6b2fec22b3f65a6bb605945f280e99", keepsakes: KEEPS } as never,
        },
      },
    )) as { result: { content: Array<{ text: string }>; structuredContent: { keepsakes: unknown } } };
    expect(r.result.content[0]!.text).toContain("Its growing-up keepsakes: day 30 (keepsake #3).");
    expect(r.result.structuredContent.keepsakes).toEqual([{ day: 30, id: "3" }]);
  });
});
