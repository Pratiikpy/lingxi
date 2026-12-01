/**
 * Row V, the village pet (BUILD-STATUS 399): the village on the server. The store and its routes always; the weekly
 * close only when the village signer's key (LINGXI_VILLAGE_KEY_FILE, VILLAGE_PRIVATE_KEY) and VillageBook's address
 * (the deployment's villageBook) are both there, and then the key must be VillageBook's writer. The tally file goes to
 * TapeRelay too when a storage key is set up (LINGXI_TAPERELAY_KEY_FILE, TAPERELAY_KEY: store only, made once by
 * 1.2.419's wallet). Keys are read from their files and never logged.
 */
import { join } from "node:path";
import { type Hono } from "hono";
import { type Hex, type PublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  type Deployment,
  circuitFromReceipt,
  circuitMatches,
  quoteTapeout,
  sendTapeout,
  villageBookAbi,
  xLayer,
} from "@lingxi/chain";
import { readEnvFile } from "../envFile";
import type { Jobs } from "../jobs";
import { withVillage } from "../routes/village";
import { createVillageStore } from "../village";
import { type CloseIo, runClose } from "../villageClose";
import type { KeeperCheck } from "../server";

/** How often the close job looks for a week whose voting has closed. */
const CLOSE_EVERY_MS = 60_000;

export function mountVillage({
  app,
  jobs,
  chainCtx,
  dataDir,
  isKeeper,
  rpc,
}: {
  app: Hono;
  jobs: Jobs;
  chainCtx: { pub: PublicClient; deployment: Deployment } | undefined;
  dataDir: string;
  isKeeper: KeeperCheck | undefined;
  rpc: string;
}) {
  const store = createVillageStore(process.env.LINGXI_VILLAGE_STORE ?? join(dataDir, "village.json"));
  withVillage(app, store, isKeeper ? { isKeeper } : {});
  const io = closeIo(chainCtx, rpc);
  if (typeof io === "string") {
    process.stderr.write(`the village's weekly close is off: ${io}\n`);
    return { store, closing: false };
  }
  jobs.every("village-close", CLOSE_EVERY_MS, async () => {
    for (const no of store.toClose()) await runClose(store, no, io);
  });
  return { store, closing: true };
}

/** The chain side of the close, from the village signer's key; a reason instead when it cannot run. */
function closeIo(chainCtx: { pub: PublicClient; deployment: Deployment } | undefined, rpc: string): CloseIo | string {
  if (!chainCtx) return "no chain";
  const { pub, deployment: d } = chainCtx;
  if (!d.villageBook) return "VillageBook is not deployed";
  const key = readEnvFile(process.env.LINGXI_VILLAGE_KEY_FILE).VILLAGE_PRIVATE_KEY;
  if (!key) return "no village signer key";
  const account = privateKeyToAccount(key as Hex);
  if (d.villageSigner && d.villageSigner.toLowerCase() !== account.address.toLowerCase())
    return "the village key is not VillageBook's writer";
  const book = d.villageBook;
  const chain = { ...xLayer, rpcUrls: { default: { http: [rpc] } } };
  const wallet = createWalletClient({ chain, transport: http(rpc), account });
  const relayKey = readEnvFile(process.env.LINGXI_TAPERELAY_KEY_FILE).TAPERELAY_KEY;
  const wait = async (hash: Hex) => {
    const r = await pub.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error(`transaction failed: ${hash}`);
  };
  return {
    processor: d.processor,
    tapeOut: async (bytes, nands, latches) => {
      const q = await quoteTapeout(pub, d.processor, account.address, nands, latches);
      if (!q.enough) throw new Error("the village signer cannot pay for this week's tape-out");
      return (await sendTapeout(pub, wallet, d.processor, bytes, q)).hash;
    },
    circuitFromTx: async (tx, bytes) => {
      const id = await circuitFromReceipt(pub, d.processor, tx as Hex);
      if (!(await circuitMatches(pub, d.processor, id, bytes)))
        throw new Error(`circuit ${id} on chain is not the brain compiled here`);
      return id;
    },
    recorded: async (week) => {
      const n = await pub.readContract({ address: book, abi: villageBookAbi, functionName: "count" });
      if (n === 0n) return false;
      const last = await pub.readContract({ address: book, abi: villageBookAbi, functionName: "latest" });
      return Number(last.week) >= week;
    },
    record: async (week, processor, circuitId, sha) => {
      const hash = await wallet.writeContract({
        address: book,
        abi: villageBookAbi,
        functionName: "record",
        args: [BigInt(week), processor, circuitId, sha],
      });
      await wait(hash);
      return hash;
    },
    ...(relayKey
      ? {
          store: async (tally: string, week: number) => {
            const { createTapeStore } = await import("@tapestore/client");
            const s = createTapeStore({ developerKey: relayKey });
            const f = await s.upload(new TextEncoder().encode(tally), { name: `village-week-${week}.json` });
            return f.manifest;
          },
        }
      : {}),
  };
}
