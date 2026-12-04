/**
 * Deploys the founder eggs (plan 47, A3; BUILD-STATUS section 402): FounderEggs, then FounderLook, the four dawn
 * palettes from the art package, the egg contract pointed at its picture, and finally the pet registry pointed at
 * FounderLook. Before the registry is switched, every pet already on chain is read through FounderLook and must
 * come back byte for byte as PetLook gives it; after, the registry itself is read the same way. Every step prints
 * its transaction and gas, and every value is read back.
 *
 *   tsx scripts/deploy-founders.ts --deployment <json> --opens <ISO time> [--rpc <url>] [--key-file <path>]
 *       [--treasury <address>] [--mainnet-yes]
 *   tsx scripts/deploy-founders.ts --deployment <json> --opens <ISO time> --rpc <local fork> --dry
 *
 * `--dry` rehearses on a local fork of X Layer: no key is read, the registry's owner is impersonated, and nothing is
 * recorded. Only a real run writes the addresses and blocks into the deployment file. The sale's terms are plan 47's:
 * 419 eggs, 19 kept back, 2 per wallet, 0.1 OKB, holders for the first 24 hours, closing 14 days after `--opens`.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type Abi,
  type Address,
  type Hex,
  type TransactionReceipt,
  createPublicClient,
  createWalletClient,
  formatEther,
  http,
  parseEther,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { Role } from "@lingxi/art";
import { founderEggsAbi } from "../src/founderEggsAbi";
import { founderLookAbi } from "../src/founderLookAbi";
import type { FounderDeployment } from "../src/founders";
import { giftTerms } from "../src/holderGift";
import { petLookAbi } from "../src/lookAbi";
import { lookPalettes, paletteBytes } from "../src/look";
import { petRegistryAbi } from "../src/registryAbi";
import { xLayer } from "../src/tapeout";
import { assertLocal } from "./lib/forkFund";

/** Plan 47's terms (A2, D2–D4, D7). */
export const FOUNDER_TERMS = {
  supply: 419n,
  reserve: 19n,
  perWallet: 2n,
  price: parseEther("0.1"),
  holderHours: 24,
  saleDays: 14,
  treasury: "0x83240ae16af4c76637d51ab0ef2a42a8df776361" as Address,
};

type PaletteSpec = Partial<Record<Role, string>>;

const here = dirname(fileURLToPath(import.meta.url));
const arg = (n: string, f?: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] : f;
};
const say = (s: string) => process.stdout.write(`${s}\n`);
const same = (a: unknown, b: string) => String(a).toLowerCase() === b.toLowerCase();

/**
 * The four dawn palettes in FounderLook's order (gentle, bold, curious, then the shell), from the art package's
 * `FOUNDER_PALETTES`: a list of four in that order, or an object naming them. Taken through the package's namespace so
 * this script still compiles while the art is being drawn; a run without it stops here, except a rehearsal, which
 * stands in the game's own line palettes and says so.
 */
async function founderPalettes(dry: boolean): Promise<{ palettes: Hex[]; source: string }> {
  const art = (await import("@lingxi/art")) as Record<string, unknown>;
  const p = art.FOUNDER_PALETTES as
    | readonly PaletteSpec[]
    | { gentle: PaletteSpec; bold: PaletteSpec; curious: PaletteSpec; shell: PaletteSpec }
    | undefined;
  if (p) {
    const named = p as { gentle?: PaletteSpec; bold?: PaletteSpec; curious?: PaletteSpec; shell?: PaletteSpec };
    const list: ReadonlyArray<PaletteSpec | undefined> = Array.isArray(p)
      ? (p as readonly PaletteSpec[])
      : [named.gentle, named.bold, named.curious, named.shell];
    if (list.length !== 4 || list.some((x) => !x || typeof x !== "object"))
      throw new Error("FOUNDER_PALETTES must hold four palettes: gentle, bold, curious, shell");
    return { palettes: list.map((x) => paletteBytes(x ?? {})), source: "@lingxi/art FOUNDER_PALETTES" };
  }
  if (!dry) throw new Error("@lingxi/art has no FOUNDER_PALETTES yet; the dawn palettes are drawn there first");
  const { pets, eggs } = lookPalettes();
  return {
    palettes: [...pets, eggs[0] ?? pets[0]].map((x) => paletteBytes(x ?? {})),
    source: "STAND-INS (the game's own line palettes): FOUNDER_PALETTES is not in @lingxi/art yet; rehearsal only",
  };
}

const file = arg("deployment");
const opensIso = arg("opens");
if (!file || !opensIso) throw new Error("usage: --deployment <json> --opens <ISO time> [--rpc <url>] [--dry]");
const opens = Math.floor(Date.parse(opensIso) / 1000);
if (!Number.isFinite(opens)) throw new Error(`--opens ${opensIso} is not a time`);
const dry = process.argv.includes("--dry");
const d = JSON.parse(readFileSync(file, "utf8")) as FounderDeployment & { look?: Address };
const rpc = arg("rpc", d.rpc);
if (!rpc) throw new Error("no RPC given and none in the deployment file");
if (dry) assertLocal(rpc);
else if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(rpc) && !process.argv.includes("--mainnet-yes"))
  throw new Error("refusing a non-local node without --mainnet-yes");
if (!d.look) throw new Error("the deployment has no PetLook");
if (d.founderEggs && !dry) throw new Error(`founder eggs are already on record at ${d.founderEggs}`);
const look = d.look;
const treasury = (arg("treasury") ?? FOUNDER_TERMS.treasury) as Address;

const chain = { ...xLayer, rpcUrls: { default: { http: [rpc] } } };
const pub = createPublicClient({ chain, transport: http(rpc, { timeout: 120_000 }) });
const registryOwner = (await pub.readContract({
  address: d.registry,
  abi: petRegistryAbi,
  functionName: "owner",
})) as Address;

let account: Address | ReturnType<typeof privateKeyToAccount>;
if (dry) {
  // the fork lets the registry's real owner sign: no key is read
  await pub.request({ method: "anvil_impersonateAccount" as never, params: [registryOwner] as never });
  account = registryOwner;
} else {
  const env = Object.fromEntries(
    readFileSync(arg("key-file", resolve(here, "../../../../.secrets/deployer.env")) ?? "", "utf8")
      .split(/\r?\n/)
      .filter((l) => l.includes("=") && !l.startsWith("#"))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
  );
  account = privateKeyToAccount((env.DEPLOYER_PRIVATE_KEY ?? env.K) as Hex);
}
const from = typeof account === "string" ? account : account.address;
if (!same(registryOwner, from)) throw new Error(`the registry is owned by ${registryOwner}, not ${from}`);
const wallet = createWalletClient({ chain, transport: http(rpc, { timeout: 120_000 }), account });

const { palettes, source } = await founderPalettes(dry);
const terms = await giftTerms(pub, d);
if (!terms) throw new Error("the deployment has no holder gift to take the holder checks from");
const holders = {
  test1: terms.test1,
  rig: terms.rig,
  snapshotRoot: terms.snapshotRoot,
  bemMin: terms.bemMin,
  fabMin: terms.fabMin,
};
const holderEnds = opens + FOUNDER_TERMS.holderHours * 3600;
const closes = opens + FOUNDER_TERMS.saleDays * 86400;
const start = await pub.getBalance({ address: from });
say(`${dry ? "REHEARSAL on a fork" : "DEPLOY"}: deployer ${from}, ${formatEther(start)} OKB; registry ${d.registry}`);
say(`holder checks from HolderGift ${terms.gift}: Test1 ${holders.test1}, Rig ${holders.rig}`);
say(`  snapshot root ${holders.snapshotRoot}, BEM min ${holders.bemMin}, FAB min ${holders.fabMin}`);
say(`sale: ${FOUNDER_TERMS.supply} eggs, ${FOUNDER_TERMS.reserve} kept back, ${FOUNDER_TERMS.perWallet} a wallet,`);
say(`  ${formatEther(FOUNDER_TERMS.price)} OKB, treasury ${treasury}`);
say(`  opens ${new Date(opens * 1000).toISOString()}, everyone from ${new Date(holderEnds * 1000).toISOString()},`);
say(`  closes ${new Date(closes * 1000).toISOString()}`);
say(`palettes: ${source}`);

const steps: Array<{ step: string; gas: bigint; fee: bigint; tx: Hex }> = [];
async function mined(step: string, tx: Hex): Promise<TransactionReceipt> {
  const r = await pub.waitForTransactionReceipt({ hash: tx });
  if (r.status !== "success") throw new Error(`${step} failed (${tx})`);
  const fee = r.gasUsed * r.effectiveGasPrice;
  steps.push({ step, gas: r.gasUsed, fee, tx });
  say(`  ${step}: gas ${r.gasUsed}, ${formatEther(fee)} OKB, tx ${tx}`);
  return r;
}
const artifact = (name: string) =>
  JSON.parse(readFileSync(resolve(here, `../../../contracts/out/${name}.sol/${name}.json`), "utf8")) as {
    abi: Abi;
    bytecode: { object: Hex };
  };
async function send(step: string, address: Address, abi: Abi, functionName: string, args: readonly unknown[]) {
  const { request } = await pub.simulateContract({
    address,
    abi,
    functionName,
    args,
    account,
  } as never);
  return mined(step, await wallet.writeContract(request as never));
}

// 1. the egg contract
const eggsArt = artifact("FounderEggs");
const eggsRc = await mined(
  "deploy FounderEggs",
  await wallet.deployContract({
    abi: eggsArt.abi,
    bytecode: eggsArt.bytecode.object,
    args: [
      d.registry,
      from,
      treasury,
      FOUNDER_TERMS.supply,
      FOUNDER_TERMS.reserve,
      FOUNDER_TERMS.perWallet,
      FOUNDER_TERMS.price,
      BigInt(opens),
      BigInt(holderEnds),
      BigInt(closes),
      holders,
    ],
    account,
    chain,
  }),
);
const eggs = eggsRc.contractAddress;
if (!eggs) throw new Error("FounderEggs has no address");

// 2. its picture contract, which becomes the registry's renderer
const lookArt = artifact("FounderLook");
const lookRc = await mined(
  "deploy FounderLook",
  await wallet.deployContract({
    abi: lookArt.abi,
    bytecode: lookArt.bytecode.object,
    args: [look, d.registry, eggs, from],
    account,
    chain,
  }),
);
const founderLookAt = lookRc.contractAddress;
if (!founderLookAt) throw new Error("FounderLook has no address");
const founderLook: Address = founderLookAt;

// 3. the dawn palettes, then the eggs drawn through FounderLook
for (const [i, p] of palettes.entries())
  await send(`palette ${["gentle", "bold", "curious", "shell"][i]}`, founderLook, founderLookAbi, "setPalette", [
    BigInt(i),
    p,
  ]);
await send("eggs.setLook", eggs, founderEggsAbi, "setLook", [founderLook]);

// read back every term and palette
const readEggs = (functionName: string, args: readonly unknown[] = []) =>
  pub.readContract({ address: eggs, abi: founderEggsAbi, functionName, args } as never) as Promise<unknown>;
const back = {
  registry: await readEggs("registry"),
  owner: await readEggs("owner"),
  treasury: await readEggs("treasury"),
  supply: await readEggs("supply"),
  reserve: await readEggs("reserve"),
  perWallet: await readEggs("perWallet"),
  price: await readEggs("price"),
  opens: await readEggs("opens"),
  holderEnds: await readEggs("holderEnds"),
  closes: await readEggs("closes"),
  test1: await readEggs("test1"),
  rig: await readEggs("rig"),
  snapshotRoot: await readEggs("snapshotRoot"),
  bemMin: await readEggs("bemMin"),
  fabMin: await readEggs("fabMin"),
  look: await readEggs("look"),
};
const wrong = [
  !same(back.registry, d.registry) && "registry",
  !same(back.owner, from) && "owner",
  !same(back.treasury, treasury) && "treasury",
  back.supply !== FOUNDER_TERMS.supply && "supply",
  back.reserve !== FOUNDER_TERMS.reserve && "reserve",
  back.perWallet !== FOUNDER_TERMS.perWallet && "perWallet",
  back.price !== FOUNDER_TERMS.price && "price",
  back.opens !== BigInt(opens) && "opens",
  back.holderEnds !== BigInt(holderEnds) && "holderEnds",
  back.closes !== BigInt(closes) && "closes",
  !same(back.test1, holders.test1) && "test1",
  !same(back.rig, holders.rig) && "rig",
  !same(back.snapshotRoot, holders.snapshotRoot) && "snapshotRoot",
  back.bemMin !== holders.bemMin && "bemMin",
  back.fabMin !== holders.fabMin && "fabMin",
  !same(back.look, founderLook) && "look",
].filter(Boolean);
for (const [i, p] of palettes.entries()) {
  const got = (await pub.readContract({
    address: founderLook,
    abi: founderLookAbi,
    functionName: "palette",
    args: [BigInt(i)],
  })) as Hex;
  if (!same(got, p)) wrong.push(`palette ${i}`);
}
if (wrong.length) throw new Error(`read back differs: ${wrong.join(", ")}`);
say(`read back: every term, the holder checks, the four palettes and the egg picture`);

// 4. before the switch: every pet already on chain reads through FounderLook exactly as through PetLook
const next = (await pub.readContract({
  address: d.registry,
  abi: petRegistryAbi,
  functionName: "nextPetId",
})) as bigint;
async function everyPetUnchanged(through: "FounderLook" | "registry") {
  for (let id = 1n; id < next; id++) {
    const plain = await pub.readContract({ address: look, abi: petLookAbi, functionName: "tokenURI", args: [id] });
    const got =
      through === "FounderLook"
        ? await pub.readContract({ address: founderLook, abi: founderLookAbi, functionName: "tokenURI", args: [id] })
        : await pub.readContract({ address: d.registry, abi: petRegistryAbi, functionName: "tokenURI", args: [id] });
    if (got !== plain) throw new Error(`pet #${id} reads differently through ${through}`);
  }
  say(`every pet on chain (${next - 1n}) reads byte for byte as PetLook draws it, through ${through}`);
}
await everyPetUnchanged("FounderLook");
const egg = (await pub.readContract({
  address: founderLook,
  abi: founderLookAbi,
  functionName: "eggSvgOf",
  args: [1n],
})) as Hex;
if (!Buffer.from(egg.slice(2), "hex").toString("utf8").endsWith(">#1</text></svg>"))
  throw new Error("the egg picture does not carry its number");

// 5. the registry draws through FounderLook
await send("registry.setRenderer", d.registry, petRegistryAbi, "setRenderer", [founderLook]);
const renderer = await pub.readContract({ address: d.registry, abi: petRegistryAbi, functionName: "renderer" });
if (!same(renderer, founderLook)) throw new Error(`the registry renders through ${renderer}`);
await everyPetUnchanged("registry");

const end = await pub.getBalance({ address: from });
const total = steps.reduce((s, x) => s + x.gas, 0n);
say(`gas in all ${total}; spent ${formatEther(start - end)} OKB`);
say(`FounderEggs ${eggs} (block ${eggsRc.blockNumber}), FounderLook ${founderLook} (block ${lookRc.blockNumber})`);

if (dry) {
  await pub.request({ method: "anvil_stopImpersonatingAccount" as never, params: [registryOwner] as never });
  say("rehearsal: nothing recorded");
} else {
  const cur = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  writeFileSync(
    file,
    `${JSON.stringify(
      {
        ...cur,
        founderEggs: eggs,
        founderEggsBlock: Number(eggsRc.blockNumber),
        founderEggsTx: eggsRc.transactionHash,
        founderLook,
        founderLookBlock: Number(lookRc.blockNumber),
        founderLookTx: lookRc.transactionHash,
      },
      null,
      2,
    )}\n`,
  );
  say(`${file} updated`);
}
