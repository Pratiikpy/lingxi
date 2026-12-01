/**
 * Row V, the village pet (BUILD-STATUS 399): the village on the server. The store and its routes always; the weekly
 * close only when the village signer's key (LINGXI_VILLAGE_KEY_FILE, VILLAGE_PRIVATE_KEY) and VillageBook's address
 * (the deployment's villageBook) are both there, and then the key must be VillageBook's writer. The tally file goes to
 * TapeRelay too when a storage key is set up (LINGXI_TAPERELAY_KEY_FILE, TAPERELAY_KEY: store only, made once by
 * 1.2.419's wallet). Keys are read from their files and never logged.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type Hono } from "hono";
import { type Hex, type PublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  type Deployment,
  RevertedOnChain,
  circuitFromReceipt,
  circuitMatches,
  circuitMintedTo,
  quoteTapeout,
  sendTapeout,
  villageBookAbi,
  xLayer,
} from "@lingxi/chain";
import { readEnvFile } from "../envFile";
import type { Jobs } from "../jobs";
import { withVillage } from "../routes/village";
import { createVillageStore } from "../village";
import { type CloseIo, TapeReverted, runClose } from "../villageClose";
import type { KeeperCheck } from "../server";

/** How often the close job looks for a week whose voting has closed. */
const CLOSE_EVERY_MS = 60_000;

/** The node's own name for itself (web3_clientVersion), as anvil answers "anvil/v…". */
async function clientVersion(rpc: string): Promise<string> {
  const r = await fetch(rpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "web3_clientVersion", params: [] }),
    signal: AbortSignal.timeout(10_000),
  });
  return String(((await r.json()) as { result?: unknown }).result ?? "");
}

/**
 * The village's clock. On a local anvil fork only (the play harness), LINGXI_VILLAGE_CLOCK_FILE may hold a number of
 * milliseconds to add to the real time, so a journey can walk one week from proposals to its close in minutes. The RPC
 * must be exactly a local address and port, and the node must name itself anvil: a production server that reaches
 * X Layer through a local node or proxy keeps the real clock, and says so.
 */
export function villageClock(rpc: string, ask: (rpc: string) => Promise<string> = clientVersion): () => number {
  const file = process.env.LINGXI_VILLAGE_CLOCK_FILE;
  if (!file) return Date.now;
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d{1,5}\/?$/.test(rpc))
    throw new Error("LINGXI_VILLAGE_CLOCK_FILE is only for a local node");
  let anvil = false;
  void ask(rpc).then(
    (v) => {
      anvil = /^anvil\b/i.test(v);
      if (!anvil) process.stderr.write(`the village clock file is refused: the node is ${v || "unnamed"}, not anvil\n`);
    },
    () => process.stderr.write("the village clock file is refused: the node did not say what it is\n"),
  );
  return () => {
    if (!anvil) return Date.now();
    let shift = 0;
    try {
      shift = Number(readFileSync(file, "utf8").trim()) || 0;
    } catch {
      // no file yet: the real time
    }
    return Date.now() + shift;
  };
}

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
  const now = villageClock(rpc);
  const store = createVillageStore(process.env.LINGXI_VILLAGE_STORE ?? join(dataDir, "village.json"), now);
  withVillage(app, store, { now, ...(isKeeper ? { isKeeper } : {}) });
  const io = closeIo(chainCtx, rpc);
  if (typeof io === "string") {
    process.stderr.write(`the village's weekly close is off: ${io}\n`);
    return { store, closing: false };
  }
  const every = Number(process.env.LINGXI_VILLAGE_CLOSE_EVERY_MS) || CLOSE_EVERY_MS;
  jobs.every("village-close", Math.max(every, 1_000), async () => {
    // weeks close oldest first, each on its own: one that cannot finish yet never holds up the next
    for (const no of store.toClose())
      await runClose(store, no, io).catch((e: unknown) =>
        process.stderr.write(`village close of week ${no}: ${e instanceof Error ? e.message : String(e)}\n`),
      );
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
  // the key must be the writer VillageBook holds on chain, read once before anything is spent
  let writerChecked = false;
  const mustBeWriter = async () => {
    if (writerChecked) return;
    const writer = await pub.readContract({ address: book, abi: villageBookAbi, functionName: "writer" });
    if (writer.toLowerCase() !== account.address.toLowerCase())
      throw new Error("the village key is not the writer VillageBook holds on chain; nothing is spent");
    writerChecked = true;
  };
  return {
    processor: d.processor,
    block: () => pub.getBlockNumber(),
    pending: async () =>
      (await pub.getTransactionCount({ address: account.address, blockTag: "pending" })) >
      (await pub.getTransactionCount({ address: account.address, blockTag: "latest" })),
    minted: (bytes, from) => circuitMintedTo(pub, d.processor, account.address, from, bytes),
    tapeOut: async (bytes, nands, latches) => {
      await mustBeWriter();
      const q = await quoteTapeout(pub, d.processor, account.address, nands, latches);
      if (!q.enough) throw new Error("the village signer cannot pay for this week's tape-out");
      return (await sendTapeout(pub, wallet, d.processor, bytes, q)).hash;
    },
    circuitFromTx: async (tx, bytes) => {
      const id = await circuitFromReceipt(pub, d.processor, tx as Hex).catch((e: unknown) => {
        throw e instanceof RevertedOnChain ? new TapeReverted(`tape-out ${tx} reverted`) : e;
      });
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
      await mustBeWriter();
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
