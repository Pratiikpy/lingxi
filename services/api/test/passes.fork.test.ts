/**
 * The season pass and the growing-up keepsakes through the server, on a fork of X Layer mainnet (skipped unless
 * FORK_RPC and DEPLOYMENT_FILE are set). SeasonPass is deployed against the live BEM market and the market's owner makes
 * the Blossom and Lantern item kinds and grants them to it, as packages/chain's fork test and the deploy script do;
 * Keepsakes is deployed against the live registry and PetLook, as contracts/test/Keepsakes.fork.t.sol does. The
 * deployment record is given both, with their blocks and the season items by the art's piece ids, as the deploy scripts
 * write them, and the server's own reads (homeChainOf, readNumbers, the agent API) are pointed at it. The fork's clock
 * is moved into Blossom and past the first pet's thirtieth day, and put back after.
 */
import { forkHttp, petViewSettled } from "./forkRpc";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import WebSocket from "ws";
import { type Address, type Hex, type PublicClient, createPublicClient, createWalletClient, parseEther } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import {
  type KeepsakeDeployment,
  type PassDeployment,
  buyPass,
  makeKeepsake,
  outfitMarketV2Abi,
  petRegistryAbi,
  playerIdFor,
  readPet,
  seasonPassAbi,
  xLayer,
} from "@lingxi/chain";
import { DECOR, homeLinkMessage } from "@lingxi/world";
import { homeChainOf } from "../src/boot/chain";
import { createDecorStore } from "../src/decor";
import { createHomes } from "../src/homes";
import { LiveRooms, attachLive } from "../src/live";
import { createKeepsakeTally } from "../src/passes";
import { createSalesCounter, readNumbers } from "../src/numbers";
import { petView } from "../src/agentApi";

/** pieces anyone may place, with no chain rule */
const FREE = DECOR.filter((d) => !d.chain && !d.gift && !d.commission).map((d) => d.id);
const RPC = process.env.FORK_RPC;
const FILE = process.env.DEPLOYMENT_FILE;
const TREASURY: Address = "0x83240ae16af4c76637d51ab0ef2a42a8df776361";
const START = 1794787200n;
const DAY = 86_400n;
const PASS_PRICE = parseEther("0.1");
const KEEP_PRICE = parseEther("0.05");
const fromHere = (rel: string) => new URL(rel, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const artifact = (name: string) =>
  JSON.parse(readFileSync(fromHere(`../../../contracts/out/${name}.sol/${name}.json`), "utf8")) as {
    abi: never;
    bytecode: { object: Hex };
  };
/** Each season's five pieces in the contract's order, by the art's ids (packages/chain/scripts/deploy-season-pass.ts). */
const PIECES = {
  blossom: ["blossom-wreath", "petal-nose", "pinwheel", "blossom-vase", "wind-chime"],
  lantern: ["lantern-hat", "firefly-blush", "rabbit-lantern", "lantern-string", "riddle-stand"],
} as const;

describe.skipIf(!RPC || !FILE)("the season pass and the keepsakes through the server, on a mainnet fork", () => {
  it(
    "a courtyard and its pieces reach a visitor only through a wallet holding the pass; the numbers and the agent read count from the contracts",
    { timeout: 900_000 },
    async () => {
      const chain = { ...xLayer, rpcUrls: { default: { http: [RPC ?? ""] } } };
      const pub = createPublicClient({ chain, transport: forkHttp(RPC) }) as PublicClient;
      const rpc = (m: string, p: unknown[]) => pub.request({ method: m as never, params: p as never });
      // the mainnet record before the season pass and the keepsakes (on mainnet since 5 December): this test deploys its own
      const base = Object.fromEntries(
        Object.entries(JSON.parse(readFileSync(FILE!, "utf8")) as Record<string, unknown>).filter(
          ([k]) => !/^(seasonPass|seasonItems|keepsakes)/.test(k),
        ),
      ) as unknown as PassDeployment & KeepsakeDeployment & { outfitMarketV2: Address; look: Address };
      const mined = async (hash: Hex) => {
        const r = await pub.waitForTransactionReceipt({ hash });
        if (r.status !== "success") throw new Error(`reverted: ${hash}`);
        return r;
      };
      const as = async (who: Address) => {
        await rpc("anvil_impersonateAccount", [who]);
        await rpc("anvil_setBalance", [who, "0x56BC75E2D63100000"]);
        return createWalletClient({ chain, transport: forkHttp(RPC), account: who });
      };
      // the clock is moved below; the fork goes back to where it was for the suites after this one
      const snapshot = await rpc("evm_snapshot", []);
      const http = createServer();
      try {
        // before the record has either contract: no courtyard, no pass pieces, no numbers, no keepsakes
        const bare = homeChainOf({ chainCtx: { pub, deployment: base }, visitorPub: pub }).homeChain!;
        expect(bare.passesHeld).toBeUndefined();
        const sales = createSalesCounter({ rpc: RPC!, markets: [] });
        const numbersOf = (contracts: object, tally?: ReturnType<typeof createKeepsakeTally>) =>
          readNumbers({
            pub,
            counts: () => ({ hatched: 0, children: 0, saves: 0, savedSince: 0, hatchers: 0 }),
            petsIndexedTo: () => 0,
            sales,
            contracts: { registry: base.registry, ...contracts },
            ...(tally ? { keepsakeTally: tally } : {}),
            explorer: "https://www.oklink.com/xlayer",
          });
        const before = await numbersOf({});
        expect([before.passes, before.keepsakes]).toEqual([null, null]);
        expect((await petViewSettled(() => petView({ pub, deployment: base }, "1"))).body).toMatchObject({
          ok: true,
          keepsakes: null,
        });

        // SeasonPass as the deploy makes it: ten item kinds on the BEM market, granted to it, and two editions
        const market = base.outfitMarketV2;
        const marketOwner = (await pub.readContract({
          address: market,
          abi: outfitMarketV2Abi,
          functionName: "owner",
        })) as Address;
        const owner = await as(marketOwner);
        const art = artifact("SeasonPass");
        const passRc = await mined(
          await owner.deployContract({
            abi: art.abi,
            bytecode: art.bytecode.object,
            args: [marketOwner, market, TREASURY, START],
          }),
        );
        const pass = passRc.contractAddress as Address;
        const seasonItems: Record<string, Record<string, number>> = {};
        for (const [season, pieces] of Object.entries(PIECES)) {
          seasonItems[season] = {};
          const ids: bigint[] = [];
          for (const piece of pieces) {
            const id = (await pub.readContract({
              address: market,
              abi: outfitMarketV2Abi,
              functionName: "nextDesign",
            })) as bigint;
            await mined(
              await owner.writeContract({
                address: market,
                abi: outfitMarketV2Abi,
                functionName: "createItem",
                args: [piece, 100_000],
              }),
            );
            await mined(
              await owner.writeContract({
                address: market,
                abi: outfitMarketV2Abi,
                functionName: "setMinter",
                args: [id, pass, 100_000],
              }),
            );
            seasonItems[season]![piece] = Number(id);
            ids.push(id);
          }
          await mined(
            await owner.writeContract({
              address: pass,
              abi: seasonPassAbi,
              functionName: "addEdition",
              args: [season === "blossom" ? 0 : 1, PASS_PRICE, ids as never],
            }),
          );
        }

        // Keepsakes as the deploy makes it, against the live registry and PetLook (no founders on this fork)
        const keepArt = artifact("Keepsakes");
        const keepRc = await mined(
          await owner.deployContract({
            abi: keepArt.abi,
            bytecode: keepArt.bytecode.object,
            args: [
              base.registry,
              base.look,
              "0x0000000000000000000000000000000000000000",
              "0x0000000000000000000000000000000000000000",
              marketOwner,
              TREASURY,
              KEEP_PRICE,
            ],
          }),
        );
        const keepsakes = keepRc.contractAddress as Address;
        // the record as the two deploy scripts write it
        const d = {
          ...base,
          seasonPass: pass,
          seasonPassBlock: Number(passRc.blockNumber),
          seasonItems,
          keepsakes,
          keepsakesBlock: Number(keepRc.blockNumber),
        } as PassDeployment & KeepsakeDeployment;

        // into Blossom (its next round, if the fork's date is past it): a player buys the pass, and one for a friend
        const now = (await pub.getBlock()).timestamp;
        const cycle = 4n * 28n * DAY;
        const round = now < START ? 0n : (now - START) / cycle + 1n;
        await rpc("evm_setNextBlockTimestamp", [Number(START + round * cycle + 2n * DAY)]);
        await rpc("evm_mine", []);
        const alice = createWalletClient({
          chain,
          transport: forkHttp(RPC),
          account: privateKeyToAccount(generatePrivateKey()),
        });
        const bob = privateKeyToAccount(generatePrivateKey());
        await rpc("anvil_setBalance", [alice.account.address, "0x56BC75E2D63100000"]);
        await buyPass(pub, alice, d, 1, alice.account.address, PASS_PRICE);
        await buyPass(pub, alice, d, 1, bob.address, PASS_PRICE);

        // the first pet's real owner saves its thirtieth day and makes its 满月 keepsake, as the contract's fork test does
        const first = await readPet(pub, d, 1n);
        const later = (await pub.getBlock()).timestamp;
        const ready = BigInt(first.born) + 30n * DAY + 3600n;
        if (later < ready) {
          await rpc("evm_setNextBlockTimestamp", [Number(ready)]);
          await rpc("evm_mine", []);
        }
        const raiser = await as(first.owner);
        await mined(
          await raiser.writeContract({
            address: base.registry,
            abi: petRegistryAbi,
            functionName: "checkpoint",
            args: [1n, Math.max(31, first.day + 1), first.state, first.logHash],
          }),
        );
        const made = await makeKeepsake(pub, raiser, d, 1n, 30, KEEP_PRICE);

        // the numbers: passes sold per season and the OKB in; keepsakes per day and the OKB in
        const n = await numbersOf({ seasonPass: pass, keepsakes }, createKeepsakeTally(pub, keepsakes));
        expect(n.passes).toEqual({
          seasons: [
            { season: "blossom", edition: 1, price: PASS_PRICE.toString(), sold: 2 },
            { season: "lantern", edition: 2, price: PASS_PRICE.toString(), sold: 0 },
          ],
          sold: 2,
          okbReceived: (2n * PASS_PRICE).toString(),
          okbWithdrawn: "0",
        });
        expect(n.keepsakes).toEqual({
          made: { 30: 1, 100: 0, 365: 0 },
          total: 1,
          okbReceived: KEEP_PRICE.toString(),
          okbWithdrawn: "0",
        });

        // the agent read: pet 1's keepsake with its token id
        expect((await petViewSettled(() => petView({ pub, deployment: d }, "1"))).body).toMatchObject({
          ok: true,
          keepsakes: [{ day: 30, id: made.id.toString() }],
        });

        // a live room with the server's own reading of the chain
        const { homeChain } = homeChainOf({ chainCtx: { pub, deployment: d }, visitorPub: pub });
        const homes = createHomes({ chain: homeChain! });
        const rooms = new LiveRooms(createDecorStore(), homes);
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
        const HOST = "yardfork01";
        const host = await connect();
        send(host, hello(HOST, `home:${idOf(HOST)}`));
        await host.next("room");
        await host.next("decor");
        // the host places the Blossom pass's vase and the Lantern pass's string, and dresses the courtyard for Lantern
        const placed = [
          { id: "fern", x: 20, y: 90 },
          { id: "blossom-vase", x: 40, y: 90 },
          { id: "lantern-string", x: 70, y: 100 },
        ];
        // and in the courtyard: a free piece, the Blossom pass's wind chime and the Lantern pass's riddle stand
        const yard = [
          { id: "fern", x: 30, y: 100 },
          { id: "wind-chime", x: 60, y: 80 },
          { id: "riddle-stand", x: 90, y: 100 },
        ];
        send(host, { t: "decor", key: keyOf(HOST), placed, courtyard: "lantern", courtyardPlaced: yard });
        expect(await host.next("decor"), "nothing linked: no pass pieces and no courtyard").toMatchObject({
          placed: [{ id: "fern" }],
          courtyard: null,
          courtyardPlaced: [],
        });
        const guest = await connect();
        send(guest, hello("yardguest9", `home:${idOf(HOST)}`));
        await guest.next("room");
        expect(await guest.next("decor")).toMatchObject({
          placed: [{ id: "fern" }],
          courtyard: null,
          courtyardPlaced: [],
        });
        // a wallet with no pass changes nothing
        const stranger = privateKeyToAccount(generatePrivateKey());
        send(host, {
          t: "link",
          key: keyOf(HOST),
          wallet: stranger.address,
          signature: await stranger.signMessage({ message: homeLinkMessage(idOf(HOST)) }),
        });
        await host.next("linked");
        expect(await guest.next("decor")).toMatchObject({
          placed: [{ id: "fern" }],
          courtyard: null,
          courtyardPlaced: [],
        });
        // the wallet that bought the Blossom pass: the courtyard opens in Blossom (Lantern is not held), and the vase shows
        send(host, {
          t: "link",
          key: keyOf(HOST),
          wallet: alice.account.address,
          signature: await alice.account.signMessage({ message: homeLinkMessage(idOf(HOST)) }),
        });
        await host.next("linked");
        expect(await guest.next("decor")).toEqual({
          t: "decor",
          owner: idOf(HOST),
          placed: [
            { id: "fern", x: 20, y: 90 },
            { id: "blossom-vase", x: 40, y: 90 },
          ],
          courtyard: "blossom",
          // the courtyard's pieces by the same rule: the wind chime is held, the riddle stand is not
          courtyardPlaced: [
            { id: "fern", x: 30, y: 100 },
            { id: "wind-chime", x: 60, y: 80 },
          ],
        });
        // nine courtyard pieces are refused
        const nine = FREE.slice(0, 9).map((id) => ({
          id,
          x: 40,
          y: 90,
        }));
        send(host, { t: "decor", key: keyOf(HOST), placed, courtyardPlaced: nine });
        expect(await host.next("decorRefused")).toEqual({ t: "decorRefused" });
        for (const p of [host, guest]) p.ws.close();
      } finally {
        http.close();
        await rpc("evm_revert", [snapshot]);
      }
    },
  );
});
