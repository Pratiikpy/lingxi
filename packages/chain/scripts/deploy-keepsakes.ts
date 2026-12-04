/**
 * Deploys the growing-up keepsakes (plan 47, A5; BUILD-STATUS section 404): Keepsakes, reading the pet registry,
 * PetLook, and the founder eggs and FounderLook (so a founder's keepsake carries its number and dawn picture). The
 * founders must be deployed first: a keepsake contract made without them could never show a founder, so this refuses
 * to deploy without them unless `--no-founders` says so on purpose. Every value is read back.
 *
 *   tsx scripts/deploy-keepsakes.ts --deployment <json> [--rpc <url>] [--key-file <path>] [--treasury <address>]
 *       [--mainnet-yes] [--no-founders]
 *   tsx scripts/deploy-keepsakes.ts --deployment <json> --rpc <local fork> --dry [--no-founders]
 *
 * `--dry` rehearses on a local fork of X Layer: no key is read, the deployer is impersonated, and nothing is recorded.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type Abi,
  type Address,
  type Hex,
  createPublicClient,
  createWalletClient,
  formatEther,
  http,
  parseEther,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { FounderDeployment } from "../src/founders";
import { type KeepsakeDeployment } from "../src/keepsakes";
import { keepsakesAbi } from "../src/keepsakesAbi";
import { xLayer } from "../src/tapeout";
import { assertLocal } from "./lib/forkFund";

/** Plan 47's terms (A2, D6, D7). */
export const KEEPSAKE_TERMS = {
  price: parseEther("0.05"),
  treasury: "0x83240ae16af4c76637d51ab0ef2a42a8df776361" as Address,
};

const ZERO = "0x0000000000000000000000000000000000000000" as Address;
const here = dirname(fileURLToPath(import.meta.url));
const arg = (n: string, f?: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] : f;
};
const say = (s: string) => process.stdout.write(`${s}\n`);
const same = (a: unknown, b: string) => String(a).toLowerCase() === b.toLowerCase();

const file = arg("deployment");
if (!file) throw new Error("usage: --deployment <json> [--rpc <url>] [--dry] [--no-founders]");
const dry = process.argv.includes("--dry");
const noFounders = process.argv.includes("--no-founders");
const d = JSON.parse(readFileSync(file, "utf8")) as KeepsakeDeployment &
  FounderDeployment & { look?: Address; deployer: Address };
const rpc = arg("rpc", d.rpc);
if (!rpc) throw new Error("no RPC given and none in the deployment file");
if (dry) assertLocal(rpc);
else if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(rpc) && !process.argv.includes("--mainnet-yes"))
  throw new Error("refusing a non-local node without --mainnet-yes");
if (!d.look) throw new Error("the deployment has no PetLook");
if (d.keepsakes && !dry) throw new Error(`the keepsakes are already on record at ${d.keepsakes}`);
if ((!d.founderEggs || !d.founderLook) && !noFounders)
  throw new Error("the founder eggs are not deployed yet: deploy them first, or pass --no-founders on purpose");
const founders = noFounders ? ZERO : (d.founderEggs as Address);
const founderLook = noFounders ? ZERO : (d.founderLook as Address);
const treasury = (arg("treasury") ?? KEEPSAKE_TERMS.treasury) as Address;

const chain = { ...xLayer, rpcUrls: { default: { http: [rpc] } } };
const pub = createPublicClient({ chain, transport: http(rpc, { timeout: 120_000 }) });
let account: Address | ReturnType<typeof privateKeyToAccount>;
if (dry) {
  await pub.request({ method: "anvil_impersonateAccount" as never, params: [d.deployer] as never });
  await pub.request({ method: "anvil_setBalance" as never, params: [d.deployer, "0x8AC7230489E80000"] as never });
  account = d.deployer;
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
const wallet = createWalletClient({ chain, transport: http(rpc, { timeout: 120_000 }), account });
const balance = await pub.getBalance({ address: from });
say(`${dry ? "REHEARSAL on a fork" : "DEPLOY"}: deployer ${from}, ${formatEther(balance)} OKB`);
say(`price ${formatEther(KEEPSAKE_TERMS.price)} OKB a keepsake, treasury ${treasury}, founders ${founders}`);

const art = JSON.parse(readFileSync(resolve(here, "../../../contracts/out/Keepsakes.sol/Keepsakes.json"), "utf8")) as {
  abi: Abi;
  bytecode: { object: Hex };
};
const tx = await wallet.deployContract({
  abi: art.abi,
  bytecode: art.bytecode.object,
  args: [d.registry, d.look, founders, founderLook, from, treasury, KEEPSAKE_TERMS.price],
});
const rc = await pub.waitForTransactionReceipt({ hash: tx });
if (rc.status !== "success") throw new Error(`deploy failed (${tx})`);
const ks = rc.contractAddress as Address;
say(`  deploy Keepsakes: gas ${rc.gasUsed}, ${formatEther(rc.gasUsed * rc.effectiveGasPrice)} OKB, tx ${tx}`);

// read back
const read = (functionName: string, args: readonly unknown[] = []) =>
  pub.readContract({ address: ks, abi: keepsakesAbi as Abi, functionName, args } as never) as Promise<unknown>;
for (const [name, want] of [
  ["registry", d.registry],
  ["look", d.look],
  ["founders", founders],
  ["founderLook", founderLook],
  ["treasury", treasury],
  ["owner", from],
] as const) {
  if (!same(await read(name), want)) throw new Error(`${name} reads back wrong`);
}
for (const day of [30n, 100n, 365n]) {
  if ((await read("price", [day])) !== KEEPSAKE_TERMS.price) throw new Error(`the day ${day} price reads back wrong`);
}
say(
  `Keepsakes ${ks} (block ${rc.blockNumber}); spent ${formatEther(balance - (await pub.getBalance({ address: from })))} OKB`,
);

if (dry) {
  await pub.request({ method: "anvil_stopImpersonatingAccount" as never, params: [d.deployer] as never });
  say("rehearsal: nothing recorded");
} else {
  const cur = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  writeFileSync(
    file,
    `${JSON.stringify({ ...cur, keepsakes: ks, keepsakesBlock: Number(rc.blockNumber), keepsakesTx: tx }, null, 2)}\n`,
  );
  say(`${file} updated`);
}
