/**
 * Founder eggs through the game's own helpers on a fork of X Layer mainnet (skipped unless FORK_RPC points at one).
 * FounderEggs and FounderLook are deployed from contracts/out against the live registry, PetLook and holder gift, with
 * the art package's dawn palettes, and FounderLook is made the registry's renderer as the deploy does. Then: an open
 * sale bought by two new wallets and a real snapshot holder (its proof built from the snapshot file), a third egg and
 * a second number refused with the reason the screen shows, a founder hatched from a real starter brain, a kept pet
 * crowned, and the income sent to the project's real treasury, whose wallet carries an EIP-7702 delegation: the fork
 * runs X Layer's current rules, so this is the transfer mainnet will make. The gas of each player action is printed.
 */
import { forkHttp } from "./forkRpc";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type Address, type Hex, type PublicClient, createPublicClient, createWalletClient, parseEther } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { FOUNDER_PALETTES } from "@lingxi/art";
import {
  type FounderDeployment,
  type SnapshotFile,
  buyFounderEggs,
  crownPet,
  eggsHeldBy,
  founderEggsAbi,
  founderLookAbi,
  founderNumbers,
  founderRefusal,
  giftTerms,
  hatchFounder,
  hatchedPetIdFrom,
  loadSnapshot,
  paletteBytes,
  petRegistryAbi,
  readFounderSale,
  snapshotWay,
  withdrawFounderIncome,
  xLayer,
} from "../src/index";

const RPC = process.env.FORK_RPC;
const fromHere = (rel: string) => new URL(rel, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const FILE = process.env.DEPLOYMENT_FILE ?? fromHere("../deployments/xlayer.json");
const TREASURY: Address = "0x83240ae16af4c76637d51ab0ef2a42a8df776361";
const PRICE = parseEther("0.1");
const artifact = (name: string) =>
  JSON.parse(readFileSync(fromHere(`../../../contracts/out/${name}.sol/${name}.json`), "utf8")) as {
    abi: never;
    bytecode: { object: Hex };
  };

describe.skipIf(!RPC)("founder eggs on a mainnet fork, through the game's helpers", () => {
  it("sold, refused, hatched, crowned and paid out to the real treasury", { timeout: 900_000 }, async () => {
    const chain = { ...xLayer, rpcUrls: { default: { http: [RPC ?? ""] } } };
    const pub = createPublicClient({ chain, transport: forkHttp(RPC) }) as PublicClient;
    const rpc = (m: string, p: unknown[]) => pub.request({ method: m as never, params: p as never });
    // the mainnet record before the founder eggs (they are on mainnet since 5 December): this test deploys its own
    const base = Object.fromEntries(
      Object.entries(JSON.parse(readFileSync(FILE, "utf8")) as Record<string, unknown>).filter(
        ([k]) => !k.startsWith("founder"),
      ),
    ) as unknown as FounderDeployment & { look: Address };
    const keyed = async () => {
      const account = privateKeyToAccount(generatePrivateKey());
      await rpc("anvil_setBalance", [account.address, "0x56BC75E2D63100000"]);
      return createWalletClient({ chain, transport: forkHttp(RPC), account });
    };
    const as = async (who: Address) => {
      await rpc("anvil_impersonateAccount", [who]);
      await rpc("anvil_setBalance", [who, "0x56BC75E2D63100000"]);
      return createWalletClient({ chain, transport: forkHttp(RPC), account: who });
    };
    const gas = async (hash: Hex) => (await pub.waitForTransactionReceipt({ hash })).gasUsed;
    const measured: Record<string, bigint> = {};

    // the contracts, as the deploy script makes them
    const terms = await giftTerms(pub, base);
    if (!terms) throw new Error("the deployment has no holder gift");
    const now = Number((await pub.getBlock()).timestamp);
    const deployer = await keyed();
    const deployEggs = async (opens: number, holderEnds: number) => {
      const art = artifact("FounderEggs");
      const tx = await deployer.deployContract({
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
          BigInt(opens),
          BigInt(holderEnds),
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
      const at = (await pub.waitForTransactionReceipt({ hash: tx })).contractAddress;
      if (!at) throw new Error("FounderEggs was not deployed");
      return at;
    };
    // open to everyone now, the holders' day already past
    const eggs = await deployEggs(now - 2 * 86400, now - 1);
    const lookArt = artifact("FounderLook");
    const lookTx = await deployer.deployContract({
      abi: lookArt.abi,
      bytecode: lookArt.bytecode.object,
      args: [base.look, base.registry, eggs, deployer.account.address] as never,
    });
    const founderLook = (await pub.waitForTransactionReceipt({ hash: lookTx })).contractAddress;
    if (!founderLook) throw new Error("FounderLook was not deployed");
    for (const [i, p] of FOUNDER_PALETTES.entries())
      await gas(
        await deployer.writeContract({
          address: founderLook,
          abi: founderLookAbi,
          functionName: "setPalette",
          args: [BigInt(i), paletteBytes(p)],
        }),
      );
    await gas(
      await deployer.writeContract({
        address: eggs,
        abi: founderEggsAbi,
        functionName: "setLook",
        args: [founderLook],
      }),
    );
    const owner = (await pub.readContract({
      address: base.registry,
      abi: petRegistryAbi,
      functionName: "owner",
    })) as Address;
    await gas(
      await (
        await as(owner)
      ).writeContract({
        address: base.registry,
        abi: petRegistryAbi,
        functionName: "setRenderer",
        args: [founderLook],
      }),
    );
    const d: FounderDeployment = { ...base, founderEggs: eggs, founderLook };

    // the sale as the screen reads it
    const sale = await readFounderSale(pub, d);
    expect(sale).toMatchObject({
      price: PRICE,
      supply: 419,
      reserve: 19,
      perWallet: 2,
      sold: 0,
      left: 400,
      phase: "open",
    });

    // two new wallets buy one and two eggs at the price shown
    const one = await keyed();
    const two = await keyed();
    const a = await buyFounderEggs(pub, one, d, 1, PRICE);
    measured["buy 1"] = await gas(a.tx);
    expect(a.eggs).toEqual([1n]);
    const b = await buyFounderEggs(pub, two, d, 2, PRICE);
    measured["buy 2"] = await gas(b.tx);
    expect(b.eggs).toEqual([2n, 3n]);
    expect(await eggsHeldBy(pub, d, two.account.address)).toEqual([2n, 3n]);
    // a third egg for one wallet is refused before any signature, with the reason the screen shows
    const third = await buyFounderEggs(pub, two, d, 1, PRICE).catch((e: unknown) => e);
    expect(founderRefusal(third)).toBe("walletFull");
    // a price changed in flight is refused, not charged
    const moved = await buyFounderEggs(pub, one, d, 1, PRICE + 1n).catch((e: unknown) => e);
    expect(founderRefusal(moved)).toBe("priceMoved");

    // a real snapshot holder buys with the proof the game builds from the snapshot file
    const snapshotFile = JSON.parse(
      readFileSync(fromHere("../../../apps/web/public/holder-snapshot.json"), "utf8"),
    ) as SnapshotFile;
    const snap = loadSnapshot(snapshotFile, terms);
    let holder: Address | null = null;
    for (const e of snapshotFile.entries) {
      const w = e[0] as Address;
      if (BigInt(e[1]) < terms.bemMin) continue;
      if (((await pub.getCode({ address: w })) ?? "0x") !== "0x") continue;
      holder = w;
      break;
    }
    if (!holder) throw new Error("no plain BEM holder in the snapshot");
    const way = snapshotWay(snap, terms, holder);
    if (!way) throw new Error("the snapshot holder has no way");
    const h = await buyFounderEggs(pub, await as(holder), d, 1, PRICE, way);
    expect(h.eggs).toEqual([4n]);

    // a founder hatched from egg 1 with the real gentle starter brain
    const processor = base.processor as Address;
    const state = (500n << 64n) | (500n << 74n) | (500n << 84n);
    const hatched = await hatchFounder(pub, one, d, 1n, 0, processor, 1n, state);
    measured.hatch = await gas(hatched.tx);
    expect(
      await pub.readContract({
        address: base.registry,
        abi: petRegistryAbi,
        functionName: "ownerOf",
        args: [hatched.petId],
      }),
    ).toBe(one.account.address);

    // a pet two already keeps is crowned with egg 2; egg 3 cannot give it a second number
    const kept = hatchedPetIdFrom(
      await pub.waitForTransactionReceipt({
        hash: await two.writeContract({
          address: base.registry,
          abi: petRegistryAbi,
          functionName: "hatch",
          args: [two.account.address, 1, processor, 2n, state],
        }),
      }),
      base.registry,
      two.account.address,
    );
    const crownTx = await crownPet(pub, two, d, 2n, kept);
    measured.crown = await gas(crownTx);
    const again = await crownPet(pub, two, d, 3n, kept).catch((e: unknown) => e);
    expect(founderRefusal(again)).toBe("alreadyFounder");
    expect(await founderNumbers(pub, d, [hatched.petId, kept, 1n])).toEqual({
      [hatched.petId.toString()]: 1,
      [kept.toString()]: 2,
      "1": 0,
    });
    expect(await eggsHeldBy(pub, d, two.account.address)).toEqual([3n]);

    // the registry now draws the founder with its number; pet #1 is unchanged
    const uri = (await pub.readContract({
      address: base.registry,
      abi: petRegistryAbi,
      functionName: "tokenURI",
      args: [kept],
    })) as string;
    const meta = JSON.parse(Buffer.from(uri.split(",")[1] ?? "", "base64").toString("utf8")) as {
      attributes: Array<{ trait_type: string; value: unknown }>;
    };
    expect(meta.attributes.at(-1)).toEqual({ trait_type: "Founder", value: 2 });

    // the income goes to the real treasury, whoever asks
    const before = await pub.getBalance({ address: TREASURY });
    const paid = await withdrawFounderIncome(pub, await keyed(), d);
    measured.withdraw = await gas(paid.tx);
    expect(paid.amount).toBe(4n * PRICE);
    expect((await pub.getBalance({ address: TREASURY })) - before).toBe(4n * PRICE);
    expect(await pub.getBalance({ address: eggs })).toBe(0n);
    const empty = await withdrawFounderIncome(pub, one, d).catch((e: unknown) => e);
    expect(founderRefusal(empty)).toBe("nothingOwed");

    // on the holders' day the open sale is refused
    const early = { ...d, founderEggs: await deployEggs(now - 60, now + 86400) };
    expect((await readFounderSale(pub, early))?.phase).toBe("holders");
    const refused = await buyFounderEggs(pub, one, early, 1, PRICE).catch((e: unknown) => e);
    expect(founderRefusal(refused)).toBe("notOpen");

    process.stdout.write(
      `founder egg gas on the fork: ${Object.entries(measured)
        .map(([k, v]) => `${k} ${v}`)
        .join(", ")}\n`,
    );
  });
});
