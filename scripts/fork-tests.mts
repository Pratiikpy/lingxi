/**
 * `pnpm test:fork`: the server's and the chain package's tests with their fork tests switched on. For each package it
 * forks X Layer mainnet afresh at the end-to-end suite's pinned block (`e2e/fork.json`, after every Lingxi
 * deployment), funds a relayer from the public test mnemonic with OKB and BEM written into the fork, points the tests
 * at it (`FORK_RPC`, `RELAY_KEY_FILE` and `FORK_KEY_FILE`, `DEPLOYMENT_FILE`), runs `vitest run` there with any
 * arguments given (`pnpm test:fork --coverage`), and stops the fork after. `--only <package>` runs one package's. A fresh fork per package: the server's
 * breeding and goal tests move the fork's clock, and on a fork they had used the chain package's BEM market test failed
 * where on a fresh one it passes.
 * Nothing leaves this machine but reads of X Layer: the forks and every balance on them are local.
 */

import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, http, toHex, type Address, type PublicClient } from "viem";
import { mnemonicToAccount } from "viem/accounts";
// the suite's harness compiles as CommonJS (the repo root has no module type): Node hands an ES module a CommonJS
// module's `module.exports` as its default export and no named ones, so the harness is taken whole, typed as it is
import * as harness from "../e2e/harness/procs.ts";
import * as anvilStateModule from "../e2e/harness/anvilState.ts";
import { assertLocal, giveOkb, giveToken } from "../packages/chain/scripts/lib/forkFund.ts";

const { answers, forkArgs, freePort, start, stopSaving, waitFor } = (harness as unknown as { default: typeof harness })
  .default;
const { anvilStateBefore, anvilStateSince, removeAnvilState } = (
  anvilStateModule as unknown as { default: typeof anvilStateModule }
).default;
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const fork = JSON.parse(readFileSync(join(root, "e2e/fork.json"), "utf8")) as harness.PinnedFork;
/** Foundry's and Hardhat's public test mnemonic: its keys hold nothing anywhere real. */
const relayer = mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex: 7 });
const vitest = join(root, "node_modules/vitest/vitest.mjs");
/**
 * The packages with fork tests. The chain package's (hatching, saving, PetLook, the markets, buying) ran nowhere
 * automatically before A18.
 */
const PACKAGES = ["services/api", "packages/chain"];
const onlyAt = process.argv.indexOf("--only");
// `--only` with no package after it is an empty name, refused below like any unknown one
const only = onlyAt < 0 ? null : (process.argv[onlyAt + 1] ?? "");
if (only !== null && !PACKAGES.includes(only)) throw new Error(`--only takes one of ${PACKAGES.join(", ")}`);
/** What is passed on to vitest: every argument but `--only` and its package. */
const vitestArgs = process.argv.slice(2).filter((_, i, all) => all[i] !== "--only" && all[i - 1] !== "--only");

/** Runs one package's tests against a fork of its own; true when they pass. The fork's files stay after a failure. */
async function forkTestsIn(pkg: string): Promise<boolean> {
  const dir = mkdtempSync(join(tmpdir(), "lingxi-fork-tests-"));
  const port = await freePort();
  const rpc = `http://127.0.0.1:${port}`;
  assertLocal(rpc);
  // R78: the state folder this run's anvil makes is noted, to be removed after (a hard stop on Windows leaves it)
  const stateBefore = anvilStateBefore();
  const anvil = start("anvil", process.env.ANVIL_BIN ?? "anvil", forkArgs(fork, port), {
    cwd: dir,
    env: process.env,
    log: join(dir, "anvil.log"),
  });
  let state: string[] = [];
  let ok = false;
  try {
    await waitFor(
      "the fork",
      () =>
        answers(rpc, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
        }),
      60_000,
      anvil.log,
    );
    state = anvilStateSince(stateBefore);
    const pub = createPublicClient({ transport: http(rpc, { timeout: 60_000 }) }) as PublicClient;
    const deployment = JSON.parse(readFileSync(join(root, "packages/chain/deployments/xlayer.json"), "utf8")) as Record<
      string,
      unknown
    > & { itemShop: Address };
    const deploymentFile = join(dir, "deployment.json");
    writeFileSync(deploymentFile, JSON.stringify({ ...deployment, rpc }, null, 2));
    const bem = (await pub.readContract({
      address: deployment.itemShop,
      abi: [
        { type: "function", name: "bem", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
      ] as const,
      functionName: "bem",
    })) as Address;
    // a public test address may carry delegation code on X Layer that a stranger set; on the fork it is a plain wallet
    if (((await pub.getCode({ address: relayer.address })) ?? "0x") !== "0x")
      await pub.request({ method: "anvil_setCode" as never, params: [relayer.address, "0x"] as never });
    await giveOkb(pub, relayer.address, 100n * 10n ** 18n);
    await giveToken(pub, bem, relayer.address, 10_000n * 10n ** 18n);
    const keyFile = join(dir, "relayer.env");
    writeFileSync(keyFile, `K=${toHex(relayer.getHdKey().privateKey!)}\n`);

    console.log(`\nfork tests in ${pkg}`);
    // one file at a time: the fork tests share one relayer, and two of them sending at once would race for its nonce
    // P6b: awaited, never spawnSync. The fork's log is piped through this process (harness start()), and spawnSync
    // stops this process's event loop for the whole run: once anvil had written a pipe's worth of log, its write
    // blocked and the fork stopped answering anything, its CPU idle, about 80 s in; every fork test after that timed
    // out, while each alone passed (BUILD-STATUS section 328)
    const status = await new Promise<number | null>((done, fail) => {
      const run = spawn(process.execPath, [vitest, "run", "--no-file-parallelism", ...vitestArgs], {
        cwd: join(root, pkg),
        stdio: "inherit",
        env: {
          ...process.env,
          FORK_RPC: rpc,
          RELAY_KEY_FILE: keyFile,
          FORK_KEY_FILE: keyFile,
          DEPLOYMENT_FILE: deploymentFile,
        },
      });
      run.on("error", fail);
      run.on("exit", (code) => done(code));
    });
    ok = status === 0;
  } finally {
    await stopSaving(anvil);
    removeAnvilState(state);
    if (ok) rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    else console.error(`fork tests in ${pkg} failed; the fork's log and files are in ${dir}`);
  }
  return ok;
}

let status = 0;
for (const pkg of only ? [only] : PACKAGES) {
  if (!(await forkTestsIn(pkg))) {
    status = 1;
    break;
  }
}
process.exit(status);
