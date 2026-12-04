/**
 * Deploys the season pass (plan 47, A4; BUILD-STATUS section 403): SeasonPass, then on the BEM market (whose owner is
 * the deployer) the five item kinds of each season ready to sell (Blossom and Lantern: the art package's season
 * pieces), each granted to the pass as a minter, then one edition per season at plan 47's price. Every step prints its
 * transaction and gas, and every value is read back: the season clock against the game's, each edition's items and
 * price, each grant.
 *
 *   tsx scripts/deploy-season-pass.ts --deployment <json> [--rpc <url>] [--key-file <path>] [--treasury <address>]
 *       [--mainnet-yes]
 *   tsx scripts/deploy-season-pass.ts --deployment <json> --rpc <local fork> --dry
 *
 * `--dry` rehearses on a local fork of X Layer: no key is read, the market's owner is impersonated, and nothing is
 * recorded. Only a real run writes the addresses, the block and the item ids into the deployment file.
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
import { SEASON_DECOR, SEASON_WEARABLES } from "@lingxi/art";
import { SEASON_EPOCH, worldSeasonAt } from "@lingxi/game";
import { outfitMarketV2Abi } from "../src/outfitMarketV2Abi";
import { type PassDeployment, PASS_SEASONS, type PassSeason } from "../src/seasonPass";
import { seasonPassAbi } from "../src/seasonPassAbi";
import { xLayer } from "../src/tapeout";
import { assertLocal } from "./lib/forkFund";

/** Plan 47's terms (A2, D5, D7). */
export const PASS_TERMS = {
  price: parseEther("0.1"),
  /** copies each item kind may ever have, and the pass's grant: the market's own ceiling */
  copies: 100_000,
  treasury: "0x83240ae16af4c76637d51ab0ef2a42a8df776361" as Address,
};

/**
 * Each season's five pieces in the contract's order (head, face, held, two home pieces), by the art package's ids.
 * Harvest and Frost are added before their seasons with the same script once their art exists.
 */
export const EDITIONS: Partial<Record<PassSeason, readonly string[]>> = {
  blossom: ["blossom-wreath", "petal-nose", "pinwheel", "blossom-vase", "wind-chime"],
  lantern: ["lantern-hat", "firefly-blush", "rabbit-lantern", "lantern-string", "riddle-stand"],
};

const here = dirname(fileURLToPath(import.meta.url));
const arg = (n: string, f?: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] : f;
};
const say = (s: string) => process.stdout.write(`${s}\n`);
const same = (a: unknown, b: string) => String(a).toLowerCase() === b.toLowerCase();

/** A piece's English name, as the market keeps it (at most 32 bytes). */
function pieceName(id: string): string {
  const piece = SEASON_WEARABLES.find((w) => w.id === id) ?? SEASON_DECOR.find((x) => x.id === id);
  if (!piece) throw new Error(`no season piece ${id} in the art package`);
  const name = piece.name.en;
  if (Buffer.byteLength(name) > 32) throw new Error(`${id}'s name is longer than the market allows`);
  return name;
}

const file = arg("deployment");
if (!file) throw new Error("usage: --deployment <json> [--rpc <url>] [--dry]");
const dry = process.argv.includes("--dry");
const d = JSON.parse(readFileSync(file, "utf8")) as PassDeployment & { outfitMarketV2?: Address };
const rpc = arg("rpc", d.rpc);
if (!rpc) throw new Error("no RPC given and none in the deployment file");
if (dry) assertLocal(rpc);
else if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(rpc) && !process.argv.includes("--mainnet-yes"))
  throw new Error("refusing a non-local node without --mainnet-yes");
if (!d.outfitMarketV2) throw new Error("the deployment has no BEM market");
if (d.seasonPass && !dry) throw new Error(`the season pass is already on record at ${d.seasonPass}`);
const market = d.outfitMarketV2;
const treasury = (arg("treasury") ?? PASS_TERMS.treasury) as Address;
const start = BigInt(SEASON_EPOCH / 1000);

const chain = { ...xLayer, rpcUrls: { default: { http: [rpc] } } };
const pub = createPublicClient({ chain, transport: http(rpc, { timeout: 120_000 }) });
const marketOwner = (await pub.readContract({
  address: market,
  abi: outfitMarketV2Abi,
  functionName: "owner",
})) as Address;

let account: Address | ReturnType<typeof privateKeyToAccount>;
if (dry) {
  // the fork lets the market's real owner sign: no key is read
  await pub.request({ method: "anvil_impersonateAccount" as never, params: [marketOwner] as never });
  account = marketOwner;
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
if (!same(marketOwner, from)) throw new Error(`the market is owned by ${marketOwner}, not ${from}`);
const wallet = createWalletClient({ chain, transport: http(rpc, { timeout: 120_000 }), account });

const balance = await pub.getBalance({ address: from });
say(`${dry ? "REHEARSAL on a fork" : "DEPLOY"}: deployer ${from}, ${formatEther(balance)} OKB; market ${market}`);
say(
  `price ${formatEther(PASS_TERMS.price)} OKB a pass, treasury ${treasury}, season clock from ${new Date(SEASON_EPOCH).toISOString()}`,
);

const steps: Array<{ step: string; gas: bigint }> = [];
async function mined(step: string, tx: Hex): Promise<TransactionReceipt> {
  const r = await pub.waitForTransactionReceipt({ hash: tx });
  if (r.status !== "success") throw new Error(`${step} failed (${tx})`);
  steps.push({ step, gas: r.gasUsed });
  say(`  ${step}: gas ${r.gasUsed}, ${formatEther(r.gasUsed * r.effectiveGasPrice)} OKB, tx ${tx}`);
  return r;
}
async function send(step: string, address: Address, abi: Abi, functionName: string, args: readonly unknown[]) {
  const { request } = await pub.simulateContract({ address, abi, functionName, args, account } as never);
  return mined(step, await wallet.writeContract(request as never));
}
const art = JSON.parse(
  readFileSync(resolve(here, "../../../contracts/out/SeasonPass.sol/SeasonPass.json"), "utf8"),
) as {
  abi: Abi;
  bytecode: { object: Hex };
};

// 1. the pass
const passRc = await mined(
  "deploy SeasonPass",
  await wallet.deployContract({ abi: art.abi, bytecode: art.bytecode.object, args: [from, market, treasury, start] }),
);
const pass = passRc.contractAddress as Address;

// its clock is the game's: the first day of each of the next eight seasons, and the day before the clock
for (let k = 0; k < 8; k++) {
  const t = start + BigInt(k * 28 * 86_400 + 3600);
  const onChain = (await pub.readContract({
    address: pass,
    abi: seasonPassAbi,
    functionName: "seasonAt",
    args: [t],
  })) as number;
  if (PASS_SEASONS[onChain] !== worldSeasonAt(Number(t) * 1000).id) throw new Error(`the clocks disagree at ${t}`);
}

// 2. each season's item kinds, granted to the pass, then its edition
const items: Partial<Record<PassSeason, Record<string, number>>> = {};
for (const [season, pieces] of Object.entries(EDITIONS) as Array<[PassSeason, readonly string[]]>) {
  const ids: bigint[] = [];
  for (const piece of pieces) {
    const id = (await pub.readContract({
      address: market,
      abi: outfitMarketV2Abi,
      functionName: "nextDesign",
    })) as bigint;
    await send(`${season}: item ${piece}`, market, outfitMarketV2Abi as Abi, "createItem", [
      pieceName(piece),
      PASS_TERMS.copies,
    ]);
    await send(`${season}: grant ${piece}`, market, outfitMarketV2Abi as Abi, "setMinter", [
      id,
      pass,
      PASS_TERMS.copies,
    ]);
    const got = (await pub.readContract({
      address: market,
      abi: outfitMarketV2Abi,
      functionName: "design",
      args: [id],
    })) as {
      item: boolean;
      name: string;
    };
    if (!got.item || got.name !== pieceName(piece)) throw new Error(`item ${id} is not ${piece}`);
    const cap = await pub.readContract({
      address: market,
      abi: outfitMarketV2Abi,
      functionName: "minterCap",
      args: [id, pass],
    });
    if (Number(cap) !== PASS_TERMS.copies) throw new Error(`the pass's grant for ${piece} reads ${cap}`);
    ids.push(id);
  }
  const seasonIndex = PASS_SEASONS.indexOf(season);
  await send(`${season}: edition`, pass, seasonPassAbi as Abi, "addEdition", [seasonIndex, PASS_TERMS.price, ids]);
  const editionId = (await pub.readContract({
    address: pass,
    abi: seasonPassAbi,
    functionName: "editionOf",
    args: [seasonIndex],
  })) as bigint;
  const e = await pub.readContract({ address: pass, abi: seasonPassAbi, functionName: "edition", args: [editionId] });
  if (e.season !== seasonIndex || e.price !== PASS_TERMS.price || e.items.some((x, i) => x !== ids[i]))
    throw new Error(`the ${season} edition reads back wrong`);
  items[season] = Object.fromEntries(pieces.map((p, i) => [p, Number(ids[i])]));
}

const total = steps.reduce((s, x) => s + x.gas, 0n);
say(`gas in all ${total}; spent ${formatEther(balance - (await pub.getBalance({ address: from })))} OKB`);
say(`SeasonPass ${pass} (block ${passRc.blockNumber}); items ${JSON.stringify(items)}`);

if (dry) {
  await pub.request({ method: "anvil_stopImpersonatingAccount" as never, params: [marketOwner] as never });
  say("rehearsal: nothing recorded");
} else {
  const cur = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  writeFileSync(
    file,
    `${JSON.stringify(
      {
        ...cur,
        seasonPass: pass,
        seasonPassBlock: Number(passRc.blockNumber),
        seasonPassTx: passRc.transactionHash,
        seasonItems: items,
      },
      null,
      2,
    )}\n`,
  );
  say(`${file} updated`);
}
