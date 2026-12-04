/**
 * The founder eggs on the server (plan 47, A3): the index of FounderEggs' events and what the founders' wall, the family
 * tree and the numbers read from the contract. FounderEggs' address and deploy block come from the deployment record
 * (`founderEggs`, `founderEggsBlock`, written by packages/chain's deploy-founders); until the record has them, nothing
 * is walked and every reader answers as before the sale: no sale, no founders, no numbers. LINGXI_FOUNDERS_FROM starts
 * the walk later (a fork of mainnet starts at its own block).
 */

import { join } from "node:path";
import type { PublicClient } from "viem";
import {
  type Deployment,
  type FounderDeployment,
  founderNumbers,
  petLookAbi,
  petRegistryAbi,
  readFounderSale,
} from "@lingxi/chain";
import { type FounderIndex, createFounderIndex } from "../founders";
import type { FounderReads } from "../routes/founders";
import { SNAPSHOT_DIR } from "../routes/health";
import { seedStore, snapshotFits } from "../snapshot";
import type { createJobs } from "../jobs";

export interface Founders {
  /** what GET /api/founders reads */
  reads: FounderReads;
  index: FounderIndex | null;
  /** founder numbers of many pets from the contract (0 = none); empty before the contract exists */
  numbersOf: (ids: string[]) => Promise<Record<string, number>>;
}

export function startFounders({
  jobs,
  chainCtx,
  visitorPub,
  dataDir,
}: {
  jobs: ReturnType<typeof createJobs>;
  chainCtx: { pub: PublicClient; deployment: Deployment } | undefined;
  visitorPub: PublicClient;
  dataDir: string;
}): Founders {
  const d = chainCtx?.deployment as FounderDeployment | undefined;
  const eggs = d?.founderEggs ?? null;
  const fromBlock = Number(process.env.LINGXI_FOUNDERS_FROM ?? d?.founderEggsBlock ?? 0);
  let index: FounderIndex | null = null;
  if (d && eggs && fromBlock > 0) {
    const store = process.env.LINGXI_FOUNDERS_STORE ?? join(dataDir, "founders.json");
    // a fresh server starts from the snapshot in the repo when it walks the same contract from the same block
    seedStore(
      SNAPSHOT_DIR,
      "founders",
      store,
      (m) => snapshotFits(m, "founders", { founders: { address: eggs, fromBlock } }),
      (l) => console.log(l),
    );
    index = createFounderIndex({ rpc: process.env.LINGXI_RPC ?? "https://rpc.xlayer.tech", eggs, fromBlock, store });
    const walk = index;
    jobs.loop("founders", () => walk.catchUp(), 20_000);
  }
  const look = d?.look;
  const reads: FounderReads = {
    contract: eggs,
    index,
    sale: () => (d ? readFounderSale(visitorPub, d) : Promise.resolve(null)),
    ...(look
      ? {
          nameOf: async (id: string) =>
            String(
              await visitorPub.readContract({
                address: look,
                abi: petLookAbi,
                functionName: "nameOf",
                args: [BigInt(id)],
              }),
            ),
        }
      : {}),
    ...(d
      ? {
          lineOf: async (id: string) =>
            Number(
              (
                await visitorPub.readContract({
                  address: d.registry,
                  abi: petRegistryAbi,
                  functionName: "pet",
                  args: [BigInt(id)],
                })
              ).line,
            ),
        }
      : {}),
  };
  return {
    reads,
    index,
    numbersOf: (ids) =>
      d && eggs
        ? founderNumbers(
            visitorPub,
            d,
            ids.map((x) => BigInt(x)),
          )
        : Promise.resolve({}),
  };
}
