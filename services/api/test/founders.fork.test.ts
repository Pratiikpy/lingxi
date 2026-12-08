/**
 * Founder eggs on the server, on a fork of X Layer mainnet (skipped unless FORK_RPC and DEPLOYMENT_FILE are set).
 * FounderEggs is deployed from contracts/out against the live registry and holder gift, as the chain package's fork test
 * deploys it; the deployment record is given its address and deploy block, as deploy-founders writes them, and the
 * server's own boot (startFounders, homeChainOf) is pointed at it. Two players buy; one hatches a founder, the other
 * crowns a pet it keeps. Then everything the server says about founders is read through the routes and stores the
 * server runs: the index (its totals checked against the contract), /api/founders, /api/tree, the numbers, the agent
 * API, and a live room, where the number shows only through a wallet linked to the player's home.
 */
import { forkHttp, petViewSettled } from "./forkRpc";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import WebSocket from "ws";
import {
  type Address,
  type Hex,
  type PublicClient,
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  getAddress,
  keccak256,
  parseEther,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import {
  type FounderDeployment,
  buyFounderEggs,
  crownPet,
  giftTerms,
  hatchFounder,
  hatchedPetIdFrom,
  petLookAbi,
  petRegistryAbi,
  playerIdFor,
  xLayer,
} from "@lingxi/chain";
import { homeLinkMessage } from "@lingxi/world";
import { startFounders } from "../src/boot/founders";
import { homeChainOf } from "../src/boot/chain";
import { withFounders } from "../src/routes/founders";
import { withTree } from "../src/routes/chainReads";
import { withReadLimits } from "../src/readLimits";
import { readNumbers, createSalesCounter } from "../src/numbers";
import { petView } from "../src/agentApi";
import { createDecorStore } from "../src/decor";
import { createHomes } from "../src/homes";
import { LiveRooms, attachLive } from "../src/live";
import type { createJobs } from "../src/jobs";

const RPC = process.env.FORK_RPC;
const FILE = process.env.DEPLOYMENT_FILE;
const TREASURY: Address = "0x83240ae16af4c76637d51ab0ef2a42a8df776361";
const PRICE = parseEther("0.1");
const fromHere = (rel: string) => new URL(rel, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const artifact = (name: string) =>
  JSON.parse(readFileSync(fromHere(`../../../contracts/out/${name}.sol/${name}.json`), "utf8")) as {
    abi: never;
    bytecode: { object: Hex };
  };

describe.skipIf(!RPC || !FILE)("founder eggs through the server, on a mainnet fork", () => {
  it(
    "a founder made on chain is on the wall, the tree, the numbers and the agent API, and in a live room only through a linked wallet",
    { timeout: 900_000 },
    async () => {
      const chain = { ...xLayer, rpcUrls: { default: { http: [RPC ?? ""] } } };
      const pub = createPublicClient({ chain, transport: forkHttp(RPC) }) as PublicClient;
      const rpc = (m: string, p: unknown[]) => pub.request({ method: m as never, params: p as never });
      // the mainnet record before the founder eggs (they are on mainnet since 5 December): this test deploys its own
      const base = Object.fromEntries(
        Object.entries(JSON.parse(readFileSync(FILE!, "utf8")) as Record<string, unknown>).filter(
          ([k]) => !k.startsWith("founder"),
        ),
      ) as unknown as FounderDeployment;
      const keyed = async () => {
        const account = privateKeyToAccount(generatePrivateKey());
        await rpc("anvil_setBalance", [account.address, "0x56BC75E2D63100000"]);
        return createWalletClient({ chain, transport: forkHttp(RPC), account });
      };

      // FounderEggs as the deploy makes it, the sale open, against the live registry and the holder gift's terms
      const terms = await giftTerms(pub, base);
      if (!terms) throw new Error("the deployment has no holder gift");
      const now = Number((await pub.getBlock()).timestamp);
      const deployer = await keyed();
      const art = artifact("FounderEggs");
      const deployTx = await deployer.deployContract({
        abi: art.abi,
        bytecode: art.bytecode.object,
        args: [
          base.registry,
          deployer.account.address,
          TREASURY,
          419n,
          19n,
          2n,
          PRICE,
          BigInt(now - 2 * 86400),
          BigInt(now - 1),
          BigInt(now + 14 * 86400),
          {
            test1: terms.test1,
            rig: terms.rig,
            snapshotRoot: terms.snapshotRoot,
            bemMin: terms.bemMin,
            fabMin: terms.fabMin,
          },
        ] as never,
      });
      const deployed = await pub.waitForTransactionReceipt({ hash: deployTx });
      const eggs = deployed.contractAddress!;
      // the record as deploy-founders writes it
      const d: FounderDeployment = { ...base, founderEggs: eggs, founderEggsBlock: Number(deployed.blockNumber) };

      // the server before the record has the eggs: everything answers, empty
      // the server's jobs, held here: each loop the boot starts is run when the test says, as the server would run it
      const loops = new Map<string, () => unknown>();
      const jobs = { loop: (name: string, fn: () => unknown) => void loops.set(name, fn) } as unknown as ReturnType<
        typeof createJobs
      >;
      process.env.LINGXI_FOUNDERS_STORE = join(mkdtempSync(join(tmpdir(), "founders-fork-")), "founders.json");
      process.env.LINGXI_RPC = RPC;
      const before = startFounders({ jobs, chainCtx: { pub, deployment: base }, visitorPub: pub, dataDir: tmpdir() });
      expect(before.index).toBeNull();
      expect(loops.has("founders"), "nothing is walked before the record has the eggs").toBe(false);
      const emptyApp = withFounders(new Hono(), before.reads);
      expect(await (await emptyApp.request("/api/founders")).json()).toEqual({
        ok: true,
        contract: null,
        indexedTo: null,
        sale: null,
        founders: [],
      });

      // two players buy; one hatches a founder from the real gentle starter, the other crowns a pet it keeps
      const one = await keyed();
      const two = await keyed();
      const a = await buyFounderEggs(pub, one, d, 1, PRICE);
      const b = await buyFounderEggs(pub, two, d, 2, PRICE);
      expect([a.eggs, b.eggs]).toEqual([[1n], [2n, 3n]]);
      const state = (500n << 64n) | (500n << 74n) | (500n << 84n);
      const hatched = await hatchFounder(pub, one, d, 1n, 0, base.processor as Address, 1n, state);
      const kept = hatchedPetIdFrom(
        await pub.waitForTransactionReceipt({
          hash: await two.writeContract({
            address: base.registry,
            abi: petRegistryAbi,
            functionName: "hatch",
            args: [two.account.address, 1, base.processor as Address, 2n, state],
          }),
        }),
        base.registry,
        two.account.address,
      );
      // a pet two keeps and will crown later, while in a room
      const later = hatchedPetIdFrom(
        await pub.waitForTransactionReceipt({
          hash: await two.writeContract({
            address: base.registry,
            abi: petRegistryAbi,
            functionName: "hatch",
            args: [two.account.address, 2, base.processor as Address, 3n, state],
          }),
        }),
        base.registry,
        two.account.address,
      );
      const crownTx = await crownPet(pub, two, d, 2n, kept);
      // the hatched founder named as its player would name it: PetLook's setName needs a settled pet (three days on
      // chain, three days saved), so on the fork its name is written where setName writes it, PetLook's `_names` slot
      // (8, by `forge inspect PetLook storageLayout`), as Solidity keeps a short string: the bytes, then twice the length
      const nameSlot = keccak256(encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }], [hatched.petId, 8n]));
      const NAME = "Mochi";
      const word = `0x${Buffer.from(NAME).toString("hex").padEnd(62, "0")}${(NAME.length * 2).toString(16).padStart(2, "0")}`;
      await rpc("anvil_setStorageAt", [base.look, nameSlot, word]);
      expect(
        await pub.readContract({ address: base.look!, abi: petLookAbi, functionName: "nameOf", args: [hatched.petId] }),
      ).toBe(NAME);
      const H = hatched.petId.toString();
      const K = kept.toString();
      const L = later.toString();

      // the server with the record: its index reads the events once they are 20 blocks deep, and its totals are the
      // contract's own
      const founders = startFounders({ jobs, chainCtx: { pub, deployment: d }, visitorPub: pub, dataDir: tmpdir() });
      expect(founders.index).not.toBeNull();
      const walk = loops.get("founders")!;
      await walk();
      expect(founders.index!.numberOf(H), "not yet 20 blocks deep").toBe(0);
      await rpc("anvil_mine", ["0x19"]);
      await walk();
      expect(founders.index!.totals()).toEqual({
        sold: 3,
        gifted: 0,
        made: 2,
        received: (3n * PRICE).toString(),
        withdrawn: "0",
      });
      expect([founders.index!.numberOf(H), founders.index!.numberOf(K), founders.index!.numberOf(L)]).toEqual([
        1, 2, 0,
      ]);

      // GET /api/founders: the sale from the contract, the wall from the index, names from PetLook, lines from the registry
      const app = withReadLimits(new Hono());
      withFounders(app, founders.reads);
      const wall = (await (
        await app.request("/api/founders", { headers: { "cf-connecting-ip": "198.51.100.1" } })
      ).json()) as {
        contract: string;
        sale: Record<string, unknown>;
        founders: Array<Record<string, unknown>>;
      };
      expect(wall.contract).toBe(eggs);
      expect(wall.sale).toMatchObject({
        price: PRICE.toString(),
        supply: 419,
        reserve: 19,
        sold: 3,
        gifted: 0,
        used: 2,
        left: 397,
        phase: "open",
      });
      expect(wall.founders.map((f) => [f.number, f.petId, f.line, f.hatched])).toEqual([
        [1, H, "gentle", true],
        [2, K, "bold", false],
      ]);
      expect(wall.founders.map((f) => f.name)).toEqual([NAME, ""]);
      expect(wall.founders[1]!.tx).toBe(crownTx.toLowerCase());
      expect(wall.founders[0]!.egg).toEqual({ way: "public", tx: a.tx.toLowerCase() });
      expect(wall.founders[0]!.owner).toBe(
        `${getAddress(one.account.address).slice(0, 6)}…${getAddress(one.account.address).slice(-4)}`,
      );
      // limited per caller like the tree
      for (let i = 1; i < 30; i++)
        await app.request("/api/founders", { headers: { "cf-connecting-ip": "198.51.100.1" } });
      expect(
        await (await app.request("/api/founders", { headers: { "cf-connecting-ip": "198.51.100.1" } })).json(),
      ).toEqual({
        ok: false,
        reason: "busy",
      });

      // /api/tree: each founder carries its number, read from FounderEggs; pet #1 and the uncrowned pet none
      const treePet = (id: string) => ({
        id,
        line: 0,
        owner: null,
        parents: null,
        children: [],
        block: 1,
        tx: "0x",
        at: 0,
      });
      const tree = withTree(
        new Hono(),
        { pets: () => [treePet(H), treePet(K), treePet(L)], head: () => 1 },
        undefined,
        undefined,
        {
          read: founders.numbersOf,
          known: founders.index!.numberOf,
        },
      );
      const shown = (
        (await (await tree.request("/api/tree")).json()) as { pets: Array<{ id: string; founder?: number }> }
      ).pets;
      expect(Object.fromEntries(shown.map((p) => [p.id, p.founder ?? 0]))).toEqual({ [H]: 1, [K]: 2, [L]: 0 });

      // the numbers page: eggs sold, founders made and OKB received, from the contract
      const numbers = await readNumbers({
        pub,
        counts: () => ({ hatched: 0, children: 0, saves: 0, savedSince: 0, hatchers: 0 }),
        petsIndexedTo: () => 0,
        sales: createSalesCounter({ rpc: RPC!, markets: [] }),
        contracts: { registry: base.registry, founderEggs: eggs },
        explorer: "https://www.oklink.com/xlayer",
      });
      expect(numbers.founders).toEqual({
        sold: 3,
        gifted: 0,
        made: 2,
        okbReceived: (3n * PRICE).toString(),
        okbWithdrawn: "0",
      });

      // the agent API and MCP's pet read
      expect((await petViewSettled(() => petView({ pub, deployment: d }, H))).body).toMatchObject({
        ok: true,
        founder: 1,
      });
      expect((await petViewSettled(() => petView({ pub, deployment: d }, L))).body).toMatchObject({
        ok: true,
        founder: null,
      });

      // a live room, with the server's own reading of the chain (homeChainOf)
      const { homeChain } = homeChainOf({ chainCtx: { pub, deployment: d }, visitorPub: pub });
      const rooms = new LiveRooms(createDecorStore(), createHomes({ chain: homeChain!, freshMs: 0 }));
      const http = createServer();
      attachLive(http, rooms, ["http://ok.test"]);
      await new Promise<void>((r) => http.listen(0, r));
      const port = (http.address() as AddressInfo).port;
      const connect = (): Promise<{
        ws: WebSocket;
        next: (t: string, ms?: number) => Promise<Record<string, unknown>>;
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
          const next = (t: string, ms = 20_000) =>
            new Promise<Record<string, unknown>>((res, rej) => {
              const i = inbox.findIndex((m) => m.t === t);
              if (i >= 0) return res(inbox.splice(i, 1)[0]!);
              const w = { t, r: (m: Record<string, unknown>) => (clearTimeout(timer), res(m)) };
              const timer = setTimeout(() => (waiters.splice(waiters.indexOf(w), 1), rej(new Error(`no ${t}`))), ms);
              waiters.push(w);
            });
          ws.on("open", () => resolve({ ws, next }));
          ws.on("error", reject);
        });
      const keyOf = (who: string) => createHash("md5").update(who).digest("hex");
      const idOf = (who: string) => playerIdFor(keyOf(who));
      const send = (p: { ws: WebSocket }, m: unknown) => p.ws.send(JSON.stringify(m));
      const hello = (who: string, space: string, petId?: string) => ({
        t: "hello",
        id: idOf(who),
        key: keyOf(who),
        name: "Pip",
        line: "gentle",
        stage: "child",
        mood: 2,
        space,
        ...(petId ? { petId } : {}),
      });
      const link = async (p: { ws: WebSocket; next: (t: string) => Promise<unknown> }, who: string, w: typeof one) => {
        send(p, {
          t: "link",
          key: keyOf(who),
          wallet: w.account.address,
          signature: await w.account.signMessage({ message: homeLinkMessage(idOf(who)) }),
        });
        await p.next("linked");
      };
      try {
        const watcher = await connect();
        send(watcher, hello("watcher0001", "room:91"));
        await watcher.next("room");

        // someone claiming the founder's pet id, with no linked wallet, is shown plain however often it asks
        const claimer = await connect();
        send(claimer, hello("claimer0001", "room:91", H));
        await watcher.next("joined");
        send(claimer, { t: "recrown" });
        await expect(watcher.next("founder", 3_000)).rejects.toThrow("no founder");
        // and linking a wallet that does not own the pet changes nothing
        await link(claimer, "claimer0001", two);
        await expect(watcher.next("founder", 3_000)).rejects.toThrow("no founder");

        // the founder's own player, its wallet linked: the room hears its number
        const owner = await connect();
        send(owner, hello("founder0001", `home:${idOf("founder0001")}`));
        await owner.next("room");
        await link(owner, "founder0001", one);
        send(owner, hello("founder0001", "room:91", H));
        expect(await watcher.next("founder")).toEqual({ t: "founder", id: idOf("founder0001"), founder: 1 });

        // a pet crowned while its player is in the room shows its number once the player asks the server to look again
        const crowner = await connect();
        send(crowner, hello("crowner0001", `home:${idOf("crowner0001")}`));
        await crowner.next("room");
        await link(crowner, "crowner0001", two);
        send(crowner, hello("crowner0001", "room:91", L));
        await watcher.next("joined");
        await expect(watcher.next("founder", 3_000)).rejects.toThrow("no founder");
        await crownPet(pub, two, d, 3n, later);
        send(crowner, { t: "recrown" });
        expect(await watcher.next("founder")).toEqual({ t: "founder", id: idOf("crowner0001"), founder: 3 });
        for (const p of [watcher, claimer, owner, crowner]) p.ws.close();
      } finally {
        http.close();
        delete process.env.LINGXI_FOUNDERS_STORE;
        delete process.env.LINGXI_RPC;
      }
    },
  );
});
