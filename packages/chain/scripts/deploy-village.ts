/**
 * Deploys VillageBook (plan 41 row V) from the village signer, its one writer, and records it in the deployment file.
 * The writer and TapeOut's factory are read back from the chain before the file is written; on X Layer the contract
 * is then verified on Sourcify. The village signer's key is read from a key file (VILLAGE_PRIVATE_KEY), never from
 * the command line, and never printed.
 *
 *   tsx scripts/deploy-village.ts --deployment <json> --key-file <path> [--rpc <url>] [--mainnet-yes]
 */

import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type Hex, createPublicClient, createWalletClient, formatEther, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { Deployment } from "../src/registry";
import { FACTORY, xLayer } from "../src/tapeout";
import { villageBookAbi } from "../src/villageBookAbi";

const here = dirname(fileURLToPath(import.meta.url));
const arg = (n: string, f?: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] : f;
};

async function main() {
  const file = arg("deployment");
  const keyFile = arg("key-file");
  if (!file || !keyFile) throw new Error("--deployment and --key-file are needed");
  const d = JSON.parse(readFileSync(file, "utf8")) as Deployment;
  const rpc = arg("rpc", d.rpc);
  if (!rpc) throw new Error("no RPC: give --rpc or a deployment that names one");
  const local = /^http:\/\/(127\.0\.0\.1|localhost)/.test(rpc);
  if (!local && !process.argv.includes("--mainnet-yes"))
    throw new Error("refusing a non-local node without --mainnet-yes");
  if (d.villageBook && !process.argv.includes("--again"))
    throw new Error(`a VillageBook is already recorded: ${d.villageBook}`);
  const env = Object.fromEntries(
    readFileSync(keyFile, "utf8")
      .split(/\r?\n/)
      .filter((l) => l.includes("="))
      .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
  );
  const key = env.VILLAGE_PRIVATE_KEY as Hex | undefined;
  if (!key) throw new Error("the key file has no VILLAGE_PRIVATE_KEY");
  const account = privateKeyToAccount(key);
  const chain = { ...xLayer, rpcUrls: { default: { http: [rpc] } } };
  const pub = createPublicClient({ chain, transport: http(rpc) });
  const wallet = createWalletClient({ chain, transport: http(rpc), account });
  const art = JSON.parse(
    readFileSync(resolve(here, "../../../contracts/out/VillageBook.sol/VillageBook.json"), "utf8"),
  ) as {
    abi: readonly unknown[];
    bytecode: { object: Hex };
  };
  const before = await pub.getBalance({ address: account.address });
  const r = await pub.waitForTransactionReceipt({
    hash: await wallet.deployContract({
      abi: art.abi,
      bytecode: art.bytecode.object,
      args: [account.address, FACTORY],
    }),
  });
  if (r.status !== "success" || !r.contractAddress) throw new Error("the deployment failed");
  const book = r.contractAddress;
  const writer = await pub.readContract({ address: book, abi: villageBookAbi, functionName: "writer" });
  const factory = await pub.readContract({ address: book, abi: villageBookAbi, functionName: "factory" });
  if (writer.toLowerCase() !== account.address.toLowerCase() || factory.toLowerCase() !== FACTORY.toLowerCase())
    throw new Error("VillageBook does not read back as deployed");
  writeFileSync(
    file,
    JSON.stringify(
      { ...d, villageBook: book, villageBookBlock: Number(r.blockNumber), villageSigner: account.address },
      null,
      2,
    ) + "\n",
  );
  const after = await pub.getBalance({ address: account.address });
  console.log(
    `VillageBook ${book} (block ${r.blockNumber}), writer ${writer}; cost ${formatEther(before - after)} OKB`,
  );
  if (!local) {
    // Sourcify, as the other contracts are: forge sends the sources and settings the contract was compiled with
    const v = spawnSync(
      "forge",
      [
        "verify-contract",
        book,
        "src/VillageBook.sol:VillageBook",
        "--chain-id",
        "196",
        "--verifier",
        "sourcify",
        "--constructor-args",
        `0x${account.address.slice(2).padStart(64, "0")}${FACTORY.slice(2).padStart(64, "0")}`.toLowerCase(),
        "--watch",
      ],
      { cwd: resolve(here, "../../../contracts"), encoding: "utf8", shell: true },
    );
    console.log(v.stdout.trim() || v.stderr.trim());
  }
}

main().catch((e) => (console.error(e), process.exit(1)));
