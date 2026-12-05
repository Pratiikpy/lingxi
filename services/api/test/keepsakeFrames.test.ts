/**
 * A keepsake's frame in a visited home (plan 47, A5): a frame names the keepsake it shows, and visitors see it only when
 * X Layer says that keepsake exists, is held by one of the home's linked wallets, and is of the frame's day. Nothing
 * rests on the owner's word: a wrong owner, a wrong day, a missing keepsake, no keepsakes contract, or a chain that
 * cannot be read each leave the frame out. The chain here is a fake; the reader is also run against a fake client.
 */
import { createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import type { Address, PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { playerIdFor } from "@lingxi/chain";
import { cleanPlaced, createDecorStore } from "../src/decor";
import { type HomeChain, createHomes, homeLinkMessage, visible } from "../src/homes";
import { LiveRooms, attachLive } from "../src/live";
import { type KeepsakeFact, frameDay, keepsakeFacts } from "../src/passes";

const alice = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
const bob = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");
const KEY = "a".repeat(32);
const MINE = playerIdFor(KEY);
const KEEPS = "0x0000000000000000000000000000000000cee900" as Address;

/** A chain with keepsakes (unless `keepsakes` is false): each token's holder and day as the test sets them. */
function fakeChain({ keepsakes = true }: { keepsakes?: boolean } = {}) {
  const state = {
    tokens: {} as Record<string, KeepsakeFact>,
    down: false,
    reads: 0,
    asked: [] as string[],
  };
  const chain: HomeChain = {
    roomPacks: async () => 0,
    piecesHeld: async () => [],
    ownerOf: async () => alice.address,
    nameColour: async () => 0,
    ...(keepsakes
      ? {
          keepsakes: async (ids: readonly bigint[]) => {
            state.reads++;
            state.asked.push(...ids.map(String));
            if (state.down) throw new Error("rpc");
            return ids.map((id) => state.tokens[id.toString()] ?? null);
          },
        }
      : {}),
  };
  return { state, chain };
}

async function linked(chain: HomeChain, wallet = alice) {
  const homes = createHomes({ chain });
  const r = await homes.link(MINE, wallet.address, await wallet.signMessage({ message: homeLinkMessage(MINE) }));
  expect(r.ok).toBe(true);
  return homes;
}

describe("a frame names its keepsake (plan 47, A5)", () => {
  it("only a frame carries a keepsake, and only by a token id's shape", () => {
    expect(
      cleanPlaced([
        { id: "frame-30", x: 20, y: 90, keepsake: "7" },
        { id: "frame-100", x: 30, y: 90, keepsake: "0" },
        { id: "frame-365", x: 40, y: 90, keepsake: 9 },
        { id: "fern", x: 50, y: 90, keepsake: "3" },
      ]),
    ).toEqual([
      { id: "frame-30", x: 20, y: 90, keepsake: "7" },
      { id: "frame-100", x: 30, y: 90 },
      { id: "frame-365", x: 40, y: 90 },
      { id: "fern", x: 50, y: 90 },
    ]);
    expect(frameDay("frame-100")).toBe(100);
    expect(frameDay("frame-7")).toBeNull();
    expect(frameDay("fern")).toBeNull();
  });

  it("is kept with the home and its courtyard, in memory and across a restart, even at the room's lowest row", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "lingxi-frames-")), "decor.json");
    const placed = [
      { id: "fern", x: 20, y: 124 },
      { id: "frame-30", x: 122, y: 124, keepsake: "12345678901234567890" },
      { id: "frame-100", x: 40, y: 90 },
    ];
    const yard = [{ id: "frame-365", x: 60, y: 124, keepsake: "4" }];
    const store = createDecorStore(file);
    expect(store.set(MINE, KEY, placed, undefined, yard)).toEqual(placed);
    expect(store.get(MINE)).toEqual(placed);
    expect(store.courtyardPlaced(MINE)).toEqual(yard);
    await new Promise((r) => setTimeout(r, 2_300));
    const again = createDecorStore(file);
    expect(again.get(MINE)).toEqual(placed);
    expect(again.courtyardPlaced(MINE)).toEqual(yard);
  });
});

describe("which keepsakes the chain vouches for (plan 47, A5)", () => {
  it("one a linked wallet holds is vouched for with its day; another wallet's, or one that does not exist, is not", async () => {
    const { state, chain } = fakeChain();
    state.tokens["1"] = { owner: alice.address, day: 30 };
    state.tokens["2"] = { owner: bob.address, day: 100 };
    const homes = await linked(chain);
    expect([...(await homes.keepsakesVouched(MINE, ["1", "2", "3", "junk", "0"]))]).toEqual([["1", 30]]);
    expect(state.asked, "only token ids are asked about").toEqual(["1", "2", "3"]);
  });

  it("nothing without a linked wallet, or before the keepsakes are deployed", async () => {
    const { state, chain } = fakeChain();
    state.tokens["1"] = { owner: alice.address, day: 30 };
    expect((await createHomes({ chain }).keepsakesVouched(MINE, ["1"])).size).toBe(0);
    expect(state.reads, "no wallet: nothing read").toBe(0);
    const bare = fakeChain({ keepsakes: false });
    expect((await (await linked(bare.chain)).keepsakesVouched(MINE, ["1"])).size).toBe(0);
  });

  it("a chain that cannot be read vouches for nothing new; what it said before stands, and is checked against the links now", async () => {
    const { state, chain } = fakeChain();
    state.tokens["1"] = { owner: alice.address, day: 30 };
    const homes = await linked(chain);
    state.down = true;
    expect((await homes.keepsakesVouched(MINE, ["1"])).size, "unreadable, nothing read before").toBe(0);
    state.down = false;
    expect([...(await homes.keepsakesVouched(MINE, ["1"]))]).toEqual([["1", 30]]);
    state.down = true;
    expect([...(await homes.keepsakesVouched(MINE, ["1"]))], "a keepsake never moves: kept").toEqual([["1", 30]]);
    homes.unlink(MINE, alice.address);
    expect((await homes.keepsakesVouched(MINE, ["1"])).size, "the wallet unlinked: no longer vouched").toBe(0);
  });

  it("reads each keepsake once; one that did not exist is asked about again only after a while; at most six a home", async () => {
    const { state, chain } = fakeChain();
    state.tokens["1"] = { owner: alice.address, day: 30 };
    const homes = await linked(chain);
    await homes.keepsakesVouched(MINE, ["1", "2"]);
    state.tokens["2"] = { owner: alice.address, day: 100 };
    expect([...(await homes.keepsakesVouched(MINE, ["1", "2"]))], "the missing one is not read again at once").toEqual([
      ["1", 30],
    ]);
    expect(state.reads).toBe(1);
    await homes.keepsakesVouched(MINE, ["1", "2", "3", "4", "5", "6", "7", "8"]);
    expect(state.asked.slice(2)).toEqual(["3", "4", "5", "6"]);
  });
});

describe("what visitors see of a frame (plan 47, A5)", () => {
  const view = { capacity: 12, held: [] as string[] };
  const frames = new Map([
    ["1", 30],
    ["2", 100],
  ]);

  it("a frame shows only with a vouched keepsake of its own day", () => {
    const placed = [
      { id: "frame-30", x: 10, y: 90, keepsake: "1" },
      { id: "frame-100", x: 20, y: 90, keepsake: "1" },
      { id: "frame-365", x: 30, y: 90, keepsake: "9" },
      { id: "fern", x: 40, y: 90 },
    ];
    expect(visible(placed, view, frames)).toEqual([
      { id: "frame-30", x: 10, y: 90, keepsake: "1" },
      { id: "fern", x: 40, y: 90 },
    ]);
  });

  it("a frame naming no keepsake, or held by name alone, is left out", () => {
    const placed = [{ id: "frame-100", x: 20, y: 90 }];
    expect(visible(placed, { capacity: 12, held: ["frame-100"] }, frames)).toEqual([]);
    expect(visible([{ id: "frame-100", x: 20, y: 90, keepsake: "2" }], view)).toEqual([]);
  });
});

describe("reading keepsakes from the chain (plan 47, A5)", () => {
  /** a client whose multicall answers ownerOf and page per token, a missing token failing both */
  const pubOf = (tokens: Record<string, KeepsakeFact>, down = false) => {
    const calls: Array<{ functionName: string; address: string }> = [];
    const pub = {
      multicall: async ({
        contracts,
        allowFailure,
      }: {
        contracts: Array<{ functionName: string; address: string; args: [bigint] }>;
        allowFailure: boolean;
      }) => {
        expect(allowFailure).toBe(true);
        if (down) throw new Error("rpc");
        calls.push(...contracts);
        return contracts.map((c) => {
          const t = tokens[c.args[0].toString()];
          if (!t) return { status: "failure", error: new Error("ERC721NonexistentToken") };
          return { status: "success", result: c.functionName === "ownerOf" ? t.owner : { day: t.day, petId: 1n } };
        });
      },
    } as unknown as PublicClient;
    return { pub, calls };
  };

  it("who holds each keepsake and its day in one multicall; null for one that does not exist", async () => {
    const { pub, calls } = pubOf({ "5": { owner: bob.address, day: 365 } });
    expect(await keepsakeFacts(pub, KEEPS, [5n, 6n])).toEqual([{ owner: bob.address, day: 365 }, null]);
    expect(calls.map((c) => c.functionName)).toEqual(["ownerOf", "page", "ownerOf", "page"]);
    expect(calls.every((c) => c.address === KEEPS)).toBe(true);
    expect(await keepsakeFacts(pub, KEEPS, [])).toEqual([]);
  });

  it("a chain that cannot be read throws rather than answering", async () => {
    await expect(keepsakeFacts(pubOf({}, true).pub, KEEPS, [1n])).rejects.toThrow("rpc");
  });
});

describe("a frame in a visited home (plan 47, A5)", () => {
  const { state, chain } = fakeChain();
  const rooms = new LiveRooms(createDecorStore(), createHomes({ chain }));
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

  it("reaches a visitor with its keepsake only when the chain vouches for it through a linked wallet", async () => {
    state.tokens["11"] = { owner: alice.address, day: 30 };
    state.tokens["12"] = { owner: bob.address, day: 100 };
    state.tokens["13"] = { owner: alice.address, day: 100 };
    const host = await connect();
    send(host, hello("framehost", `home:${idOf("framehost")}`));
    await host.next("room");
    await host.next("decor");
    // a 满月 frame with the host's own keepsake, a 百日 frame claiming someone else's, a 周岁 frame claiming a 百日 one
    const placed = [
      { id: "frame-30", x: 20, y: 90, keepsake: "11" },
      { id: "frame-100", x: 40, y: 90, keepsake: "12" },
      { id: "frame-365", x: 60, y: 90, keepsake: "13" },
      { id: "fern", x: 80, y: 90 },
    ];
    send(host, { t: "decor", key: keyOf("framehost"), placed });
    expect((await host.next("decor")).placed, "no linked wallet: no frame").toEqual([{ id: "fern", x: 80, y: 90 }]);

    send(host, {
      t: "link",
      key: keyOf("framehost"),
      wallet: alice.address,
      signature: await alice.signMessage({ message: homeLinkMessage(idOf("framehost")) }),
    });
    await host.next("linked");
    const shown = [
      { id: "frame-30", x: 20, y: 90, keepsake: "11" },
      { id: "fern", x: 80, y: 90 },
    ];
    expect((await host.next("decor")).placed).toEqual(shown);

    const visitor = await connect();
    send(visitor, hello("framevisit", `home:${idOf("framehost")}`));
    await visitor.next("room");
    expect((await visitor.next("decor")).placed, "the visitor sees the vouched frame and its keepsake").toEqual(shown);

    // the host claims a keepsake that does not exist for the 满月 frame: it leaves the home
    send(host, { t: "decor", key: keyOf("framehost"), placed: [{ id: "frame-30", x: 20, y: 90, keepsake: "99" }] });
    expect((await visitor.next("decor")).placed).toEqual([]);
    for (const p of [host, visitor]) p.ws.close();
  });
});
