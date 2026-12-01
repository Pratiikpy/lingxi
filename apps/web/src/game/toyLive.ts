/**
 * Row T (BUILD-STATUS 398): the circuit toy's one live question to X Layer, through the proof page's client: X Layer's
 * public nodes in turn, Lingxi's server only when every one of them failed, and the answer says which.
 */
import { petRegistryAbi, processorAbi } from "@lingxi/chain";
import { deployment } from "./network";
import { proofClient } from "./proofRpc";
import { type Situation, type ToyTarget, askChain } from "./toyChain";
import type { Beat } from "../play/toy";

export interface LiveAnswer extends Beat {
  block: bigint;
  /** true when every public node failed and Lingxi's server answered */
  viaServer: boolean;
  /** the processor and registry asked, for the toy to name */
  processor: string;
}

let asked = 0;

export async function askLive(target: ToyTarget, s: Situation): Promise<LiveAnswer> {
  if (!deployment) throw new Error("no deployment on this network");
  const d = deployment;
  let viaServer = false;
  const client = proofClient(asked++, (_host, fallback) => {
    if (fallback) viaServer = true;
  });
  const beat = await askChain(target, s, {
    block: () => client.getBlockNumber(),
    read: (q) =>
      q.functionName === "step"
        ? client.readContract({
            address: d.processor,
            abi: processorAbi,
            functionName: "step",
            args: q.args as [bigint, `0x${string}`, `0x${string}`],
            blockNumber: q.blockNumber,
          })
        : client.readContract({
            address: d.registry,
            abi: petRegistryAbi,
            functionName: "replayStep",
            args: q.args as [bigint, bigint, number],
            blockNumber: q.blockNumber,
          }),
  });
  return { ...beat, viaServer, processor: d.processor };
}
