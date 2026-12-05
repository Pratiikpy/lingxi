/**
 * Adds the seasons the deployed SeasonPass still lacks (plan 47 A4; BUILD-STATUS section 403): for each, on the BEM
 * market (owned by the deployer) its five item kinds made ready to sell and each granted to the pass as a minter, then
 * the season's edition at plan 47's price. Nothing else is touched: the seasons already on chain, their items, their
 * prices and the pass itself stay as they are. Every step prints its transaction and gas, and every value is read
 * back (each item's name, each grant, the edition's season, price and items).
 *
 *   tsx scripts/add-season-editions.ts --deployment <json> [--seasons harvest,frost] [--rpc <url>] [--key-file <path>]
 *       [--mainnet-yes]
 *   tsx scripts/add-season-editions.ts --deployment <json> --rpc <local fork> --dry
 *
 * Without --seasons every missing season is added. `--dry` rehearses on a local fork of X Layer: no key is read, the
 * owners are impersonated, nothing is recorded, and after the editions are added the fork's clock is moved into each
 * new season to buy one pass with a funded test wallet and read its five copies back. Only a real run writes the new
 * seasons' item ids into the deployment file, beside the earlier ones.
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
  numberToHex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { SEASON_EPOCH, nextWorldSeason } from "@lingxi/game";
import { outfitMarketV2Abi } from "../src/outfitMarketV2Abi";
import { type PassDeployment, PASS_SEASONS, readEditions } from "../src/seasonPass";
import { seasonPassAbi } from "../src/seasonPassAbi";
import { xLayer } from "../src/tapeout";
import { assertLocal } from "./lib/forkFund";
import { ALL_EDITIONS, PASS_TERMS, type SeasonItems, pieceName, seasonsToAdd, withSeasons } from "./lib/seasonEditions";

const here = dirname(fileURLToPath(import.meta.url));
const arg = (n: string, f?: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] : f;
};
const say = (s: string) => process.stdout.write(`${s}\n`);
const same = (a: unknown, b: string) => String(a).toLowerCase() === b.toLowerCase();

const file = arg("deployment");
if (!file) throw new Error("usage: --deployment <json> [--seasons harvest,frost] [--rpc <url>] [--dry]");
const dry = process.argv.includes("--dry");
const d = JSON.parse(readFileSync(file, "utf8")) as PassDeployment & { outfitMarketV2?: Address };
const rpc = arg("rpc", d.rpc);
if (!rpc) throw new Error("no RPC given and none in the deployment file");
if (dry) assertLocal(rpc);
else if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(rpc) && !process.argv.includes("--mainnet-yes"))
  throw new Error("refusing a non-local node without --mainnet-yes");
if (!d.outfitMarketV2) throw new Error("the deployment has no BEM market");
if (!d.seasonPass) throw new Error("the deployment has no season pass: deploy it with deploy-season-pass.ts first");
const market = d.outfitMarketV2;
const pass = d.seasonPass;

const chain = { ...xLayer, rpcUrls: { default: { http: [rpc] } } };
const pub = createPublicClient({ chain, transport: http(rpc, { timeout: 120_000 }) });

// what the chain and the record already hold
const onChain = (await readEditions(pub, d)).map((e) => e.season);
const asked = arg("seasons")
  ?.split(",")
  .map((s) => s.trim());
const seasons = seasonsToAdd(onChain, d.seasonItems ?? {}, asked);
say(`on chain: ${onChain.join(", ") || "none"}; to add: ${seasons.join(", ") || "nothing"}`);
if (seasons.length === 0) process.exit(0);

const [marketOwner, passOwner] = (await Promise.all([
  pub.readContract({ address: market, abi: outfitMarketV2Abi, functionName: "owner" }),
  pub.readContract({ address: pass, abi: seasonPassAbi, functionName: "owner" }),
])) as [Address, Address];
if (!same(marketOwner, passOwner))
  throw new Error(`the market (${marketOwner}) and the pass (${passOwner}) differ in owner`);

let account: Address | ReturnType<typeof privateKeyToAccount>;
if (dry) {
  await pub.request({ method: "anvil_impersonateAccount" as never, params: [passOwner] as never });
  account = passOwner;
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
if (!same(passOwner, from)) throw new Error(`the pass and the market are owned by ${passOwner}, not ${from}`);
const wallet = createWalletClient({ chain, transport: http(rpc, { timeout: 120_000 }), account });

const balance = await pub.getBalance({ address: from });
say(
  `${dry ? "REHEARSAL on a fork" : "ADD"}: owner ${from}, ${formatEther(balance)} OKB; pass ${pass}; market ${market}`,
);
for (const s of seasons) say(`  ${s}: ${ALL_EDITIONS[s].map((p) => `${p} "${pieceName(p)}"`).join(", ")}`);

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

const added: SeasonItems = {};
for (const season of seasons) {
  const pieces = ALL_EDITIONS[season];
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
    })) as { item: boolean; name: string; maxSupply: number };
    if (!got.item || got.name !== pieceName(piece) || got.maxSupply !== PASS_TERMS.copies)
      throw new Error(`item ${id} is not ${piece}`);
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
  if (e.season !== seasonIndex || e.price !== PASS_TERMS.price || e.sold !== 0 || e.items.some((x, i) => x !== ids[i]))
    throw new Error(`the ${season} edition reads back wrong`);
  added[season] = Object.fromEntries(pieces.map((p, i) => [p, Number(ids[i])]));
  say(`  ${season}: edition #${editionId}, items ${ids.join(", ")}`);
}

// the seasons already on chain are untouched: same editions, same items, in the same order
const after = await readEditions(pub, d);
for (const s of onChain) {
  const e = after.find((x) => x.season === s);
  const want = Object.values(d.seasonItems?.[s] ?? {});
  if (!e || e.items.some((x, i) => x !== want[i])) throw new Error(`the ${s} edition changed`);
}
if (after.length !== onChain.length + seasons.length) throw new Error(`the pass lists ${after.length} editions`);

const total = steps.reduce((s, x) => s + x.gas, 0n);
say(`gas in all ${total}; spent ${formatEther(balance - (await pub.getBalance({ address: from })))} OKB`);
say(`added ${JSON.stringify(added)}`);

if (dry) {
  await pub.request({ method: "anvil_stopImpersonatingAccount" as never, params: [passOwner] as never });
  // a pass of each new season bought on the fork, in its season, and its five copies read back
  const buyer = "0x00000000000000000000000000000000000b0e01" as Address;
  await pub.request({ method: "anvil_setBalance" as never, params: [buyer, numberToHex(10n ** 18n)] as never });
  await pub.request({ method: "anvil_impersonateAccount" as never, params: [buyer] as never });
  const buyerWallet = createWalletClient({ chain, transport: http(rpc, { timeout: 120_000 }), account: buyer });
  for (const season of seasons) {
    const block = await pub.getBlock();
    let next = nextWorldSeason(Math.max(Number(block.timestamp) * 1000, SEASON_EPOCH));
    while (next.season.id !== season) next = nextWorldSeason(next.at);
    await pub.request({
      method: "evm_setNextBlockTimestamp" as never,
      params: [numberToHex(next.at / 1000 + 3600)] as never,
    });
    await pub.request({ method: "evm_mine" as never, params: [] as never });
    const ours = after.find((e) => e.season === season);
    if (!ours) throw new Error(`no ${season} edition to buy`);
    const edition = BigInt(ours.id);
    const { request } = await pub.simulateContract({
      address: pass,
      abi: seasonPassAbi,
      functionName: "buy",
      args: [edition, buyer, PASS_TERMS.price],
      account: buyer,
      value: PASS_TERMS.price,
    });
    const r = await pub.waitForTransactionReceipt({ hash: await buyerWallet.writeContract(request) });
    if (r.status !== "success") throw new Error(`a ${season} pass could not be bought`);
    const ids = Object.values(added[season] ?? {}).map(BigInt);
    const held = (await pub.readContract({
      address: market,
      abi: outfitMarketV2Abi,
      functionName: "balanceOfBatch",
      args: [ids.map(() => buyer), ids],
    })) as readonly bigint[];
    if (held.some((b) => b !== 1n)) throw new Error(`the ${season} pass gave ${held.join(",")}`);
    say(
      `  bought a ${season} pass on ${new Date(next.at).toISOString().slice(0, 10)}: gas ${r.gasUsed}, five copies held`,
    );
  }
  await pub.request({ method: "anvil_stopImpersonatingAccount" as never, params: [buyer] as never });
  say("rehearsal: nothing recorded");
} else {
  const cur = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown> & { seasonItems?: SeasonItems };
  writeFileSync(
    file,
    `${JSON.stringify({ ...cur, seasonItems: withSeasons(cur.seasonItems ?? {}, added) }, null, 2)}\n`,
  );
  say(`${file} updated`);
}
