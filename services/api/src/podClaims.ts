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
import { createPublicClient, http, parseAbiItem } from "viem";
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
  v: 1;
  next: number;
  wallets: Record<string, WalletClaims>;
}

/** The two calls the index makes of a node; a viem client is one, and tests give their own. */
export interface LogsClient {
  getBlockNumber(o?: { cacheTime?: number }): Promise<bigint>;
  getLogs(q: { address: string; event: unknown; fromBlock: bigint; toBlock: bigint }): Promise<readonly ClaimLog[]>;
}
/** A Claimed log as the index reads it. */
export interface ClaimLog {
  args: { to?: string; amount?: bigint };
  blockNumber: bigint | null;
  transactionHash: string | null;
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
  paceMs?: number;
}

export function createPodClaims(opts: PodClaimsOptions) {
  const make = (url: string) =>
    createPublicClient({ transport: http(url, { timeout: 30_000, retryCount: 0 }) }) as unknown as LogsClient;
  const logsUrl = opts.logsRpc ?? LOGS_RPC;
  const wide = opts.wide ?? (logsUrl ? make(logsUrl) : null);
  const narrow = opts.narrow ?? make(opts.rpc);
  let data: Stored = { v: 1, next: opts.fromBlock ?? POD_FROM_BLOCK, wallets: {} };
  if (opts.store && hasStore(opts.store)) {
    try {
      const held = readStore(opts.store) as Stored;
      if (held.v === 1) data = held;
    } catch {
      // a damaged file starts again from the deploy block: everything in it is on X Layer
    }
  }
  const save = () => {
    if (opts.store) saveJson(opts.store, undefined, JSON.stringify(data));
  };
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let running = false;
  /** the chain's head at the last catch-up, so a reader can tell how far behind the index is */
  let lastHead = 0;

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

  function add(logs: readonly ClaimLog[]) {
    for (const l of logs) {
      const args = l.args;
      if (!args.to || args.amount === undefined) continue;
      const w = args.to.toLowerCase();
      const held = data.wallets[w] ?? { total: "0", count: 0, last: [] };
      data.wallets[w] = {
        total: (BigInt(held.total) + args.amount).toString(),
        count: held.count + 1,
        last: [
          { tx: l.transactionHash ?? "", block: Number(l.blockNumber), amount: args.amount.toString() },
          ...held.last,
        ].slice(0, KEEP_LAST),
      };
    }
  }

  return {
    /** Reads forward to the chain's head, at most `maxWindows` windows; returns how many claims were added. */
    async catchUp(maxWindows = 200): Promise<number> {
      if (running) return 0;
      running = true;
      let added = 0;
      try {
        const head = Number(
          await (wide ?? narrow).getBlockNumber({ cacheTime: 0 }).catch(() => narrow.getBlockNumber({ cacheTime: 0 })),
        );
        lastHead = head;
        for (let i = 0; i < maxWindows && data.next <= head; i++) {
          // the wide node first; a window it does not answer is read again in narrow steps from the game's node
          const wideTo = Math.min(head, data.next + WIDE_WINDOW - 1);
          const got = wide ? await logsFrom(wide, data.next, wideTo) : null;
          if (got) {
            add(got);
            added += got.length;
            data.next = wideTo + 1;
          } else {
            const to = Math.min(head, data.next + NARROW_WINDOW - 1);
            const some = await logsFrom(narrow, data.next, to);
            if (!some) break;
            add(some);
            added += some.length;
            data.next = to + 1;
          }
          save();
          await sleep(opts.paceMs ?? 200);
        }
        return added;
      } finally {
        running = false;
      }
    },
    /** A wallet's claims, or none. */
    wallet(address: string): WalletClaims | null {
      return data.wallets[address.toLowerCase()] ?? null;
    },
    /** The block the index has read to, and the sum of every claim (which equals the contract's totalMined once caught up). */
    status(): { readTo: number; head: number; total: string; wallets: number } {
      let total = 0n;
      for (const w of Object.values(data.wallets)) total += BigInt(w.total);
      return {
        readTo: data.next - 1,
        head: lastHead,
        total: total.toString(),
        wallets: Object.keys(data.wallets).length,
      };
    },
  };
}
export type PodClaims = ReturnType<typeof createPodClaims>;
