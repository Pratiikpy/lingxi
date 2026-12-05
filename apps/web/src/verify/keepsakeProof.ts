/**
 * What the proof page shows of a pet's growing-up keepsakes (plan 47 A5, "How a player meets it" 4): each keepsake made
 * for it, its day, who made it, when, and the transaction.
 *
 * P47-9: this was a scan of Keepsakes' Made events from the deploy block to the latest, and X Layer's public RPCs answer
 * an eth_getLogs over more than 100 blocks with an error, so on mainnet the row never came and the console showed two
 * failed requests. The keepsakes are now read from the contract itself (`made(petId, day)` for each day, then
 * `ownerOf` and `page`), which needs no scan at all. The transaction is then looked for only near the block the page's
 * own `madeAt` points to, in windows the RPCs accept; when it is not found there, the row says when it was made instead.
 */
import { type Address, type Hex, type PublicClient, parseAbi, parseAbiItem } from "viem";
import { KEEPSAKE_DAYS, type KeepsakeDeployment } from "@lingxi/chain";

export interface KeepsakeProof {
  id: bigint;
  day: number;
  raiser: Address;
  /** seconds since 1970, from the page */
  madeAt: number;
  /** the transaction that made it, when it was found near its block */
  tx: Hex | null;
}

const ABI = parseAbi([
  "function made(uint256 petId, uint256 day) view returns (uint256)",
  "function ownerOf(uint256 id) view returns (address)",
  "function page(uint256 id) view returns ((uint64 petId, uint16 day, uint32 savedDay, uint40 born, uint40 madeAt, uint64 founder, bytes32 logHash, uint256 state, string name))",
]);
const MADE = parseAbiItem(
  "event Made(uint256 indexed keepsake, uint256 indexed petId, uint16 indexed day, address raiser, uint256 paid)",
);

/** The most blocks one eth_getLogs may span on X Layer's public RPCs. */
export const LOG_SPAN = 100n;
/** How many windows either side of the estimate are tried before the row goes without its transaction. */
const WINDOWS = 6;

/** A pet's keepsakes, by day; null when the deployment has no keepsakes. */
export async function readKeepsakeProof(
  pc: PublicClient,
  d: KeepsakeDeployment,
  petId: bigint,
): Promise<KeepsakeProof[] | null> {
  if (!d.keepsakes) return null;
  const address = d.keepsakes as Address;
  const ids = await pc.multicall({
    allowFailure: false,
    contracts: KEEPSAKE_DAYS.map((day) => ({
      address,
      abi: ABI,
      functionName: "made" as const,
      args: [petId, BigInt(day)] as const,
    })),
  });
  const made = KEEPSAKE_DAYS.flatMap((day, i) => (ids[i] && ids[i] > 0n ? [{ day, id: ids[i] }] : []));
  if (!made.length) return [];
  const facts = await pc.multicall({
    allowFailure: false,
    contracts: made.flatMap(({ id }) => [
      { address, abi: ABI, functionName: "ownerOf" as const, args: [id] as const },
      { address, abi: ABI, functionName: "page" as const, args: [id] as const },
    ]),
  });
  const out: KeepsakeProof[] = made.map(({ day, id }, i) => ({
    id,
    day,
    raiser: facts[2 * i] as Address,
    madeAt: Number((facts[2 * i + 1] as { madeAt: number | bigint }).madeAt),
    tx: null,
  }));
  return Promise.all(out.map(async (k) => ({ ...k, tx: await txNear(pc, address, k, d.keepsakesBlock) })));
}

/** The Made transaction of one keepsake, looked for in windows the RPCs accept around the block its time points to. */
async function txNear(
  pc: PublicClient,
  address: Address,
  k: KeepsakeProof,
  deployedAt: number | undefined,
): Promise<Hex | null> {
  try {
    const latest = await pc.getBlock();
    const from = BigInt(deployedAt ?? 0);
    const first = from > 0n ? await pc.getBlock({ blockNumber: from }) : null;
    // the chain's own pace since the contract was made, so the estimate holds however long blocks take
    const perBlock =
      first && latest.number > first.number
        ? Number(latest.timestamp - first.timestamp) / Number(latest.number - first.number)
        : 1;
    const back = BigInt(Math.max(0, Math.round((Number(latest.timestamp) - k.madeAt) / Math.max(perBlock, 0.1))));
    const guess = latest.number - back;
    for (let w = 0; w <= WINDOWS; w++) {
      for (const side of w === 0 ? [0n] : [-1n, 1n]) {
        const start = guess + side * BigInt(w) * LOG_SPAN - LOG_SPAN / 2n;
        const lo = start < from ? from : start;
        const hi = lo + LOG_SPAN - 1n > latest.number ? latest.number : lo + LOG_SPAN - 1n;
        if (hi < lo) continue;
        const logs = await pc.getLogs({ address, event: MADE, args: { keepsake: k.id }, fromBlock: lo, toBlock: hi });
        if (logs[0]) return logs[0].transactionHash;
      }
    }
  } catch {
    // a window the RPC turns down leaves the row with its date: the keepsake itself was already read from the contract
  }
  return null;
}
