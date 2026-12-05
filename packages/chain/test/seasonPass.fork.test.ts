/**
 * The season pass through the game's own helpers on a fork of X Layer mainnet (skipped unless FORK_RPC points at one).
 * SeasonPass is deployed from contracts/out against the live BEM market, and the market's owner makes the Blossom and
 * Lantern item kinds and grants the pass, as the deploy script does. Then: the contract's season equals the game's on
 * every day of four years; a pass bought in its season delivers its five real item copies and is read back as held;
 * a second pass for the same wallet and an out-of-season pass are refused with the reason the screen shows; a pass
 * bought for a friend lands with the friend; and the income reaches the project's real treasury (an EIP-7702 wallet:
 * the fork runs X Layer's current rules, so this is the transfer mainnet will make).
 */
import { forkHttp } from "./forkRpc";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type Address, type Hex, type PublicClient, createPublicClient, createWalletClient, parseEther } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { worldSeasonAt } from "@lingxi/game";
import {
  type PassDeployment,
  buyPass,
  outfitMarketV2Abi,
  passRefusal,
  passesHeld,
  readEditions,
  seasonOnChain,
  seasonPassAbi,
  withdrawPassIncome,
  xLayer,
} from "../src/index";

const RPC = process.env.FORK_RPC;
const fromHere = (rel: string) => new URL(rel, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const FILE = process.env.DEPLOYMENT_FILE ?? fromHere("../deployments/xlayer.json");
const TREASURY: Address = "0x83240ae16af4c76637d51ab0ef2a42a8df776361";
const START = 1794787200n;
const DAY = 86_400n;
const PRICE = parseEther("0.1");
const artifact = (name: string) =>
  JSON.parse(readFileSync(fromHere(`../../../contracts/out/${name}.sol/${name}.json`), "utf8")) as {
    abi: never;
    bytecode: { object: Hex };
  };

describe.skipIf(!RPC)("the season pass on a mainnet fork, through the game's helpers", () => {
  it(
    "keeps the game's clock, sells in season, refuses out of it and pays the treasury",
    { timeout: 900_000 },
    async () => {
      const chain = { ...xLayer, rpcUrls: { default: { http: [RPC ?? ""] } } };
      const pub = createPublicClient({ chain, transport: forkHttp(RPC) }) as PublicClient;
      const rpc = (m: string, p: unknown[]) => pub.request({ method: m as never, params: p as never });
      // the mainnet record before the season pass and the keepsakes (on mainnet since 5 December): this test deploys its own
      const base = Object.fromEntries(
        Object.entries(JSON.parse(readFileSync(FILE, "utf8")) as Record<string, unknown>).filter(
          ([k]) => !/^(seasonPass|seasonItems|keepsakes)/.test(k),
        ),
      ) as unknown as PassDeployment & { outfitMarketV2: Address };
      const keyed = async () => {
        const account = privateKeyToAccount(generatePrivateKey());
        await rpc("anvil_setBalance", [account.address, "0x56BC75E2D63100000"]);
        return createWalletClient({ chain, transport: forkHttp(RPC), account });
      };
      const market = base.outfitMarketV2;
      const marketOwner = (await pub.readContract({
        address: market,
        abi: outfitMarketV2Abi,
        functionName: "owner",
      })) as Address;
      await rpc("anvil_impersonateAccount", [marketOwner]);
      await rpc("anvil_setBalance", [marketOwner, "0x56BC75E2D63100000"]);
      const owner = createWalletClient({ chain, transport: forkHttp(RPC), account: marketOwner });
      const mined = async (hash: Hex) => {
        const r = await pub.waitForTransactionReceipt({ hash });
        if (r.status !== "success") throw new Error(`reverted: ${hash}`);
        return r;
      };

      // the pass, as the deploy script makes it
      const art = artifact("SeasonPass");
      const deployTx = await owner.deployContract({
        abi: art.abi,
        bytecode: art.bytecode.object,
        args: [marketOwner, market, TREASURY, START],
      });
      const pass = (await mined(deployTx)).contractAddress as Address;
      const d: PassDeployment = { ...base, seasonPass: pass };
      const kinds = async (names: string[]) => {
        const ids: bigint[] = [];
        for (const name of names) {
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
              args: [name, 100_000],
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
          ids.push(id);
        }
        return ids as unknown as readonly [bigint, bigint, bigint, bigint, bigint];
      };
      const blossomItems = await kinds([
        "Blossom wreath",
        "Petal on the nose",
        "Paper pinwheel",
        "Blossom branch vase",
        "Wind chime",
      ]);
      const lanternItems = await kinds([
        "Lantern hat",
        "Firefly blush",
        "Rabbit lantern",
        "String of lanterns",
        "Lantern riddle stand",
      ]);
      await mined(
        await owner.writeContract({
          address: pass,
          abi: seasonPassAbi,
          functionName: "addEdition",
          args: [0, PRICE, blossomItems],
        }),
      );
      await mined(
        await owner.writeContract({
          address: pass,
          abi: seasonPassAbi,
          functionName: "addEdition",
          args: [1, PRICE, lanternItems],
        }),
      );

      // the clock: every day of four years, the contract's season is the game's
      const days = Array.from({ length: 4 * 366 }, (_, i) => START + BigInt(i) * DAY + 12n * 3600n);
      const onChain = await pub.multicall({
        allowFailure: false,
        contracts: days.map((t) => ({
          address: pass,
          abi: seasonPassAbi,
          functionName: "seasonAt" as const,
          args: [t] as const,
        })),
      });
      const names = ["blossom", "lantern", "harvest", "frost"];
      days.forEach((t, i) => expect(names[onChain[i] as number], String(t)).toBe(worldSeasonAt(Number(t) * 1000).id));
      expect(
        await pub.readContract({ address: pass, abi: seasonPassAbi, functionName: "seasonAt", args: [START - 1n] }),
      ).toBe(255);

      // move the fork into Blossom (its next round, if the fork's date is past it)
      const now = (await pub.getBlock()).timestamp;
      const cycle = 4n * 28n * DAY;
      const round = now < START ? 0n : (now - START) / cycle + 1n;
      await rpc("evm_setNextBlockTimestamp", [Number(START + round * cycle + 2n * DAY)]);
      await rpc("evm_mine", []);
      expect(await seasonOnChain(pub, d)).toBe("blossom");

      const editions = await readEditions(pub, d);
      expect(editions.map((e) => [e.season, e.price, e.sold])).toEqual([
        ["blossom", PRICE, 0],
        ["lantern", PRICE, 0],
      ]);

      const alice = await keyed();
      const friend = privateKeyToAccount(generatePrivateKey()).address;
      const buyGas = (
        await pub.waitForTransactionReceipt({ hash: await buyPass(pub, alice, d, 1, alice.account.address, PRICE) })
      ).gasUsed;
      expect(await passesHeld(pub, d, alice.account.address)).toEqual(["blossom"]);
      for (const id of blossomItems) {
        expect(
          await pub.readContract({
            address: market,
            abi: outfitMarketV2Abi,
            functionName: "balanceOf",
            args: [alice.account.address, id],
          }),
        ).toBe(1n);
      }

      // refusals the screen explains
      const refused = async (f: () => Promise<unknown>) => {
        try {
          await f();
        } catch (e) {
          return passRefusal(e);
        }
        return "went through";
      };
      expect(await refused(() => buyPass(pub, alice, d, 1, alice.account.address, PRICE))).toBe("alreadyOwned");
      expect(await refused(() => buyPass(pub, alice, d, 2, alice.account.address, PRICE))).toBe("notInSeason");
      expect(await refused(() => buyPass(pub, alice, d, 1, friend, PRICE + 1n))).toBe("priceMoved");

      // a pass for a friend lands with the friend
      await buyPass(pub, alice, d, 1, friend, PRICE);
      expect(await passesHeld(pub, d, friend)).toEqual(["blossom"]);

      // the income reaches the real treasury
      const before = await pub.getBalance({ address: TREASURY });
      await withdrawPassIncome(pub, alice, d);
      expect((await pub.getBalance({ address: TREASURY })) - before).toBe(2n * PRICE);
      console.log(`season pass gas: buy ${buyGas}`);
    },
  );
});
