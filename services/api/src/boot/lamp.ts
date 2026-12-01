/**
 * Row M, the miner's lamp (BUILD-STATUS 400): FabX's PoD claims indexed from X Layer and served at /api/lamp/:wallet.
 * The index reads through LINGXI_LOGS_RPC (the TapeOut ecosystem's node by default; "" for the game's node only) and
 * keeps its place in LINGXI_POD_CLAIMS_STORE, a copy of events anyone can re-read on X Layer.
 */
import { join } from "node:path";
import type { Hono } from "hono";
import type { Jobs } from "../jobs";
import { createPodClaims } from "../podClaims";
import { withLamp } from "../routes/lamp";

/** How often the index reads forward. */
const EVERY_MS = 120_000;

export function mountLamp({ app, jobs, dataDir, rpc }: { app: Hono; jobs: Jobs; dataDir: string; rpc: string }) {
  const claims = createPodClaims({
    rpc,
    logsRpc: process.env.LINGXI_LOGS_RPC,
    store: process.env.LINGXI_POD_CLAIMS_STORE ?? join(dataDir, "pod-claims.json"),
  });
  withLamp(app, claims);
  jobs.every("pod-claims", EVERY_MS, () => claims.catchUp(), { now: true });
  return claims;
}
