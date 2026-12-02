/**
 * Row M, the miner's lamp (BUILD-STATUS 400): every FAB claim from FabX's Proof-of-Design mining on X Layer, summed by
 * the wallet it went to. The PoD contract emits `Claimed(key, to, amount)` on each claim; summed over every wallet the
 * total is the contract's own `totalMined` (checked on 2026-12-02), so a wallet's sum is its lifetime FAB mined.
 *
 * X Layer's public nodes answer log queries over at most 100 blocks; the TapeOut ecosystem's node (LINGXI_LOGS_RPC,
 * rpc.xmake.org by default, the one fabx.tech reads with) answers 50,000, so the index walks with it and falls back to
 * the game's own node in 100-block windows when it does not answer. Its place is kept in a file; everything in it is a
 * copy of events anyone can re-read on X Layer.
 */
import { createPublicClient, http, parseAbi, parseAbiItem } from "viem";
import { hasStore, readStore, saveJson } from "./durable";

/** FabX's PoD mining contract on X Layer, and the block it was deployed at. */
export const POD_MINING = "0x4F6A2312D80753BdAFd35DDB1Bf4BB14C43F8265" as const;
export const POD_FROM_BLOCK = 73_042_958;
/** The ecosystem's node that answers wide log ranges. */
export const LOGS_RPC = "https://rpc.xmake.org/rpc/196";

const CLAIMED = parseAbiItem("event Claimed(bytes32 indexed key, address indexed to, uint256 amount)");

/** Blocks per query on the wide node, and on the public nodes (which refuse more than 100). */
export const WIDE_WINDOW = 50_000;
export const NARROW_WINDOW = 100;
/** How many of a wallet's latest claims are kept, for the Pet tab's links. */
const KEEP_LAST = 5;

export interface WalletClaims {
  /** lifetime FAB claimed, in FAB's smallest units, as a decimal string */
  total: string;
  count: number;
  last: Array<{ tx: string; block: number; amount: string }>;
}

interface Stored {
  v: 2;
  next: number;
  /** the sum of every claim, kept as it grows */
  total: string;
  wallets: Record<string, WalletClaims>;
}

/** Blocks left unread behind the head, so a claim a reorg removes is never counted (X Layer's blocks come each second). */
export const CONFIRMATIONS = 20;
/** How long the wide node is left alone after it fails. */
export const WIDE_REST_MS = 5 * 60_000;
/** Windows walked between saves when nothing is found. */
const SAVE_EVERY = 20;
const TX = /^0x[0-9a-f]{64}$/i;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const TOTAL_MINED = parseAbi(["function totalMined() view returns (uint256)"]);

const sumOf = (wallets: Record<string, WalletClaims>) =>
  Object.values(wallets)
    .reduce((t, w) => t + BigInt(w.total), 0n)
    .toString();

/** A stored index of the right shape: its place a whole block number, each wallet's total a whole number. */
function sound(v: unknown): v is Stored {
  if (!v || typeof v !== "object") return false;
  const s = v as Omit<Partial<Stored>, "v"> & { v?: number };
  if ((s.v !== 1 && s.v !== 2) || !Number.isSafeInteger(s.next) || !s.wallets || typeof s.wallets !== "object")
    return false;
  return Object.entries(s.wallets).every(
    ([k, w]) =>
      ADDRESS.test(k) && /^\d+$/.test(String(w?.total)) && Number.isSafeInteger(w?.count) && Array.isArray(w?.last),
  );
}

/** The two calls the index makes of a node; a viem client is one, and tests give their own. */
export interface LogsClient {
  getBlockNumber(o?: { cacheTime?: number }): Promise<bigint>;
  getLogs(q: { address: string; event: unknown; fromBlock: bigint; toBlock: bigint }): Promise<readonly ClaimLog[]>;
}
/** A Claimed log as the index reads it. */
export interface ClaimLog {
  args: { to?: string; amount?: bigint };
  address?: string;
  blockNumber: bigint | null;
  transactionHash: string | null;
  logIndex?: number | null;
  removed?: boolean;
}

export interface PodClaimsOptions {
  /** the game's own node (the fallback) */
  rpc: string;
  /** the wide node; set to "" to use only the game's */
  logsRpc?: string;
  store?: string;
  fromBlock?: number;
  /** injected clients for tests: the wide one, then the narrow one */
  wide?: LogsClient;
  narrow?: LogsClient;
  /** the contract's own total at a block (tests give their own; by default read from the game's node) */
  totalMinedAt?: (block: bigint) => Promise<bigint>;
  now?: () => number;
  paceMs?: number;
}

export function createPodClaims(opts: PodClaimsOptions) {
  const make = (url: string) => createPublicClient({ transport: http(url, { timeout: 30_000, retryCount: 0 }) });
  const logsUrl = opts.logsRpc ?? LOGS_RPC;
  const wide: LogsClient | null = opts.wide ?? (logsUrl ? (make(logsUrl) as unknown as LogsClient) : null);
  // the game's node as a viem client, made only when a test has not given its own reads
  const narrowClient = opts.narrow && opts.totalMinedAt ? null : make(opts.rpc);
  const narrow: LogsClient = opts.narrow ?? (narrowClient as unknown as LogsClient);
  /** the contract's own total at a block, read from the game's node: the index's sum must equal it */
  const totalMinedAt =
    opts.totalMinedAt ??
    (async (block: bigint) => {
      if (!narrowClient) throw new Error("no node to read totalMined from");
      return (await narrowClient.readContract({
        address: POD_MINING,
        abi: TOTAL_MINED,
        functionName: "totalMined",
        blockNumber: block,
      })) as bigint;
    });
  const fresh = (): Stored => ({ v: 2, next: opts.fromBlock ?? POD_FROM_BLOCK, total: "0", wallets: {} });
  let data: Stored = fresh();
  if (opts.store && hasStore(opts.store)) {
    try {
      const held = readStore(opts.store) as unknown;
      // only a file of the right shape is kept; anything else is read again from the deploy block (all on X Layer)
      if (sound(held)) data = { ...held, v: 2, total: held.total ?? sumOf(held.wallets) };
    } catch {
      // a damaged file starts again from the deploy block
    }
  }
  const save = () => {
    if (opts.store) saveJson(opts.store, undefined, JSON.stringify(data));
  };
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let running = false;
  /** the chain's head at the last catch-up, so a reader can tell how far behind the index is */
  let lastHead = 0;
  /** after the wide node fails, it is left alone for a while, so a node that hangs never holds the index back */
  let wideRestsUntil = 0;
  const now = opts.now ?? Date.now;

  /** The logs of one window from one node, or null when that node did not answer. */
  async function logsFrom(client: LogsClient, from: number, to: number): Promise<readonly ClaimLog[] | null> {
    try {
      return await client.getLogs({
        address: POD_MINING,
        event: CLAIMED,
        fromBlock: BigInt(from),
        toBlock: BigInt(to),
      });
    } catch {
      return null;
    }
  }

  /** Adds a window's claims; a log that is not this contract's, outside the window, removed by a reorg, malformed or
   *  repeated is left out. Returns how many were added. */
  function add(logs: readonly ClaimLog[], from: number, to: number): number {
    const seen = new Set<string>();
    let n = 0;
    for (const l of logs) {
      const block = l.blockNumber === null ? NaN : Number(l.blockNumber);
      const args = l.args;
      if (l.removed) continue;
      if (l.address !== undefined && l.address.toLowerCase() !== POD_MINING.toLowerCase()) continue;
      if (!(block >= from && block <= to)) continue;
      if (!l.transactionHash || !TX.test(l.transactionHash)) continue;
      if (!args.to || !ADDRESS.test(args.to) || args.amount === undefined || args.amount < 0n) continue;
      const id = `${l.transactionHash}:${l.logIndex ?? ""}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const w = args.to.toLowerCase();
      const held = data.wallets[w] ?? { total: "0", count: 0, last: [] };
      data.wallets[w] = {
        total: (BigInt(held.total) + args.amount).toString(),
        count: held.count + 1,
        last: [{ tx: l.transactionHash, block, amount: args.amount.toString() }, ...held.last].slice(0, KEEP_LAST),
      };
      data.total = (BigInt(data.total) + args.amount).toString();
      n++;
    }
    return n;
  }

  /** Once caught up, the sum must be the contract's own total at the block read to; if not, the index starts again. */
  async function verify(): Promise<"equal" | "rebuilt" | "unread"> {
    let onChain: bigint;
    try {
      onChain = await totalMinedAt(BigInt(data.next - 1));
    } catch {
      return "unread";
    }
    if (onChain === BigInt(data.total)) return "equal";
    process.stderr.write(
      `pod claims: the index's sum ${data.total} is not totalMined ${onChain} at block ${data.next - 1}; reading again\n`,
    );
    data = fresh();
    save();
    return "rebuilt";
  }

  return {
    /** Reads forward to the chain's head less a few blocks, at most `maxWindows` windows; how many claims were added. */
    async catchUp(maxWindows = 200): Promise<number> {
      if (running) return 0;
      running = true;
      let added = 0;
      try {
        // the head is the game's own node's: the wide node may not lead the index past it
        const narrowHead = Number(await narrow.getBlockNumber({ cacheTime: 0 }));
        const head = narrowHead - CONFIRMATIONS;
        lastHead = narrowHead;
        let unsaved = 0;
        for (let i = 0; i < maxWindows && data.next <= head; i++) {
          const useWide = wide !== null && now() >= wideRestsUntil;
          const wideTo = Math.min(head, data.next + WIDE_WINDOW - 1);
          const got = useWide ? await logsFrom(wide, data.next, wideTo) : null;
          let n: number;
          if (got) {
            n = add(got, data.next, wideTo);
            data.next = wideTo + 1;
          } else {
            if (useWide) wideRestsUntil = now() + WIDE_REST_MS;
            const to = Math.min(head, data.next + NARROW_WINDOW - 1);
            const some = await logsFrom(narrow, data.next, to);
            if (!some) break;
            n = add(some, data.next, to);
            data.next = to + 1;
          }
          added += n;
          unsaved++;
          // saved when it found something, and every so often while it walks empty blocks
          if (n > 0 || unsaved >= SAVE_EVERY) {
            save();
            unsaved = 0;
          }
          await sleep(opts.paceMs ?? 200);
        }
        if (unsaved > 0) save();
        if (data.next > head) await verify();
        return added;
      } catch {
        return added;
      } finally {
        running = false;
      }
    },
    /** A wallet's claims, or none. */
    wallet(address: string): WalletClaims | null {
      return Object.prototype.hasOwnProperty.call(data.wallets, address.toLowerCase())
        ? (data.wallets[address.toLowerCase()] ?? null)
        : null;
    },
    /** The block read to, the head seen, and the sum of every claim (the contract's totalMined, once caught up). */
    status(): { readTo: number; head: number; total: string; wallets: number } {
      return { readTo: data.next - 1, head: lastHead, total: data.total, wallets: Object.keys(data.wallets).length };
    },
  };
}
export type PodClaims = ReturnType<typeof createPodClaims>;
