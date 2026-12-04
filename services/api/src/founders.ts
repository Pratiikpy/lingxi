/**
 * Founder eggs (plan 47, A3; BUILD-STATUS 402): every egg bought or given, every pet made a founder and every OKB sent
 * to the treasury, read from FounderEggs' own events. The founders' wall, the family tree, live rooms and the numbers
 * page learn who the founders are here or from the contract's views, never from a save file or what a client says.
 *
 * X Layer's public nodes answer log queries over at most 100 blocks, so the index walks forward in windows from the
 * contract's deploy block and keeps its place in a file, as the pet history does (indexer.ts). It reads no nearer the
 * head than CONFIRMATIONS blocks, leaves out logs a reorg removed, and once it reaches that point its totals must be the
 * contract's own (sold, gifted, used, received, withdrawn) at the block it read to; if they are not, it starts again from
 * the deploy block, as the miner's lamp does (podClaims.ts). Everything in it is a copy of events anyone can re-read.
 */

import { type Address, type PublicClient, createPublicClient, getAddress, http, parseAbiItem } from "viem";
import { founderEggsAbi } from "@lingxi/chain";
import { WINDOW } from "./indexer";
import { hasStore, readStore, saveJson } from "./durable";

/** FounderEggs' events the index reads, written as the contract declares them (a test holds them to its ABI). */
export const FOUNDER_EVENTS = [
  parseAbiItem("event Bought(address indexed buyer, uint256 firstEgg, uint256 quantity, uint256 paid, uint8 way)"),
  parseAbiItem("event Gifted(address indexed to, uint256 firstEgg, uint256 quantity)"),
  parseAbiItem("event Founded(uint256 indexed eggId, uint256 indexed petId, address indexed owner, bool hatched)"),
  parseAbiItem("event Withdrawn(address indexed to, uint256 amount)"),
] as const;

/** Blocks left unread behind the head, so an event a reorg removes is never shown (X Layer's blocks come each second). */
export const FOUNDER_CONFIRMATIONS = 20;
/** Windows walked between saves when nothing is found. */
const SAVE_EVERY = 50;
const TX = /^0x[0-9a-f]{64}$/i;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** How an egg came to be: bought in the open sale, on the holders' day with an NFT or a snapshot entry, or given. */
export const EGG_WAYS = ["public", "holderNft", "holderSnapshot", "gift"] as const;
export type EggWay = (typeof EGG_WAYS)[number];

export interface EggMade {
  way: EggWay;
  /** the wallet it was minted to, lower-cased */
  to: string;
  tx: string;
  block: number;
}

export interface FounderMade {
  petId: string;
  /** the wallet that used the egg (the pet's owner then), lower-cased */
  owner: string;
  /** true for a pet hatched from the egg, false for a kept pet crowned with it */
  hatched: boolean;
  tx: string;
  block: number;
}

interface Stored {
  v: 1;
  /** what was walked: a store kept for another contract or another start starts again */
  eggs: string;
  from: number;
  next: number;
  sold: number;
  gifted: number;
  /** OKB in wei, as decimal strings */
  received: string;
  withdrawn: string;
  /** egg id (its founder number) => how it was minted */
  made: Record<string, EggMade>;
  /** egg id => the pet it made a founder */
  founders: Record<string, FounderMade>;
  /** block => timestamp (seconds), for the blocks a founder was made in */
  times: Record<string, number>;
}

/** The contract's own totals at a block, which the index's must equal once it is caught up. */
export interface FounderTotals {
  sold: bigint;
  gifted: bigint;
  used: bigint;
  received: bigint;
  withdrawn: bigint;
}

/** The calls the index makes of a node; a viem client is one, and tests give their own. */
export interface FounderLogsClient {
  getBlockNumber(o?: { cacheTime?: number }): Promise<bigint>;
  getLogs(q: {
    address: Address;
    events: typeof FOUNDER_EVENTS;
    fromBlock: bigint;
    toBlock: bigint;
  }): Promise<readonly FounderLog[]>;
  getBlock(q: { blockNumber: bigint }): Promise<{ timestamp: bigint }>;
}

/** A log as the index reads it. */
export interface FounderLog {
  eventName?: string;
  args: Record<string, unknown>;
  address?: string;
  blockNumber: bigint | null;
  transactionHash: string | null;
  logIndex?: number | null;
  removed?: boolean;
}

/** The contract's totals at `block`, read in one go from `pub`. */
export async function founderTotalsAt(pub: PublicClient, eggs: Address, block: bigint): Promise<FounderTotals> {
  const read = (functionName: keyof FounderTotals) =>
    pub.readContract({ address: eggs, abi: founderEggsAbi, functionName, blockNumber: block }) as Promise<bigint>;
  const [sold, gifted, used, received, withdrawn] = await Promise.all([
    read("sold"),
    read("gifted"),
    read("used"),
    read("received"),
    read("withdrawn"),
  ]);
  return { sold, gifted, used, received, withdrawn };
}

/** A stored index of the right shape for this contract and start. */
function sound(v: unknown, eggs: string, from: number): v is Stored {
  if (!v || typeof v !== "object") return false;
  const s = v as Partial<Stored>;
  return (
    s.v === 1 &&
    s.eggs === eggs &&
    s.from === from &&
    Number.isSafeInteger(s.next) &&
    Number.isSafeInteger(s.sold) &&
    Number.isSafeInteger(s.gifted) &&
    /^\d+$/.test(String(s.received)) &&
    /^\d+$/.test(String(s.withdrawn)) &&
    !!s.made &&
    typeof s.made === "object" &&
    !!s.founders &&
    typeof s.founders === "object" &&
    !!s.times &&
    typeof s.times === "object"
  );
}

export interface FounderIndexOptions {
  rpc: string;
  eggs: Address;
  /** the contract's deploy block */
  fromBlock: number;
  store?: string;
  /** an injected node for tests (a viem client is one) */
  client?: FounderLogsClient;
  /** the contract's totals at a block (tests give their own; by default read from the same node) */
  totalsAt?: (block: bigint) => Promise<FounderTotals>;
  confirmations?: number;
  paceMs?: number;
}

export function createFounderIndex(opts: FounderIndexOptions) {
  const eggs = opts.eggs.toLowerCase();
  const viemClient = opts.client
    ? null
    : (createPublicClient({ transport: http(opts.rpc, { timeout: 20_000, retryCount: 0 }) }) as PublicClient);
  const client: FounderLogsClient = opts.client ?? (viemClient as unknown as FounderLogsClient);
  const totalsAt =
    opts.totalsAt ??
    ((block: bigint) => {
      if (!viemClient) throw new Error("no node to read the founder totals from");
      return founderTotalsAt(viemClient, opts.eggs, block);
    });
  const confirmations = opts.confirmations ?? FOUNDER_CONFIRMATIONS;
  const fresh = (): Stored => ({
    v: 1,
    eggs,
    from: opts.fromBlock,
    next: opts.fromBlock,
    sold: 0,
    gifted: 0,
    received: "0",
    withdrawn: "0",
    made: {},
    founders: {},
    times: {},
  });
  let data: Stored = fresh();
  if (opts.store && hasStore(opts.store)) {
    try {
      const held = readStore(opts.store);
      // only a file of this contract, from this block, in this shape is kept; anything else is read again
      if (sound(held, eggs, opts.fromBlock)) data = held;
    } catch {
      // a damaged file starts again from the deploy block
    }
  }
  /** pet id => its number, rebuilt from the founders kept */
  let byPet = new Map<string, number>();
  const rebuildByPet = () => {
    byPet = new Map(Object.entries(data.founders).map(([egg, f]) => [f.petId, Number(egg)]));
  };
  rebuildByPet();
  const save = () => {
    if (opts.store) saveJson(opts.store, undefined, JSON.stringify(data));
  };
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let running = false;
  let lastHead = 0;

  /** One window's logs, patient with the public nodes' rate limits. */
  async function logsIn(from: number, to: number): Promise<readonly FounderLog[]> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await client.getLogs({
          address: opts.eggs,
          events: FOUNDER_EVENTS,
          fromBlock: BigInt(from),
          toBlock: BigInt(to),
        });
      } catch (e) {
        if (attempt >= 6) throw e;
        await sleep(2000 * (attempt + 1));
      }
    }
  }

  const whole = (v: unknown): bigint | null => (typeof v === "bigint" && v >= 0n ? v : null);
  const addressOf = (v: unknown): string | null => (typeof v === "string" && ADDRESS.test(v) ? v.toLowerCase() : null);

  /**
   * Adds a window's events in chain order; a log of another contract, outside the window, removed by a reorg,
   * malformed or repeated is left out. Returns how many were added.
   */
  async function add(logs: readonly FounderLog[], from: number, to: number): Promise<number> {
    const seen = new Set<string>();
    const ordered = [...logs].sort(
      (x, y) => Number((x.blockNumber ?? 0n) - (y.blockNumber ?? 0n)) || (x.logIndex ?? 0) - (y.logIndex ?? 0),
    );
    let n = 0;
    for (const l of ordered) {
      const block = l.blockNumber === null ? Number.NaN : Number(l.blockNumber);
      if (l.removed) continue;
      if (l.address !== undefined && l.address.toLowerCase() !== eggs) continue;
      if (!(block >= from && block <= to)) continue;
      if (!l.transactionHash || !TX.test(l.transactionHash)) continue;
      const id = `${l.transactionHash}:${l.logIndex ?? ""}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const a = l.args;
      const tx = l.transactionHash.toLowerCase();
      if (l.eventName === "Bought" || l.eventName === "Gifted") {
        const first = whole(a.firstEgg);
        const quantity = whole(a.quantity);
        const to = addressOf(l.eventName === "Bought" ? a.buyer : a.to);
        if (first === null || first === 0n || quantity === null || quantity === 0n || !to) continue;
        let way: EggWay = "gift";
        if (l.eventName === "Bought") {
          const bought = EGG_WAYS[Number(a.way)];
          const paid = whole(a.paid);
          if (!bought || bought === "gift" || paid === null) continue;
          way = bought;
          data.sold += Number(quantity);
          data.received = (BigInt(data.received) + paid).toString();
        } else data.gifted += Number(quantity);
        for (let i = 0n; i < quantity; i++) data.made[String(first + i)] = { way, to, tx, block };
      } else if (l.eventName === "Founded") {
        const egg = whole(a.eggId);
        const pet = whole(a.petId);
        const owner = addressOf(a.owner);
        if (egg === null || egg === 0n || pet === null || pet === 0n || !owner || typeof a.hatched !== "boolean")
          continue;
        data.founders[String(egg)] = { petId: String(pet), owner, hatched: a.hatched, tx, block };
        byPet.set(String(pet), Number(egg));
        if (!data.times[block])
          data.times[block] = Number((await client.getBlock({ blockNumber: BigInt(block) })).timestamp);
      } else if (l.eventName === "Withdrawn") {
        const amount = whole(a.amount);
        if (amount === null) continue;
        data.withdrawn = (BigInt(data.withdrawn) + amount).toString();
      } else continue;
      n++;
    }
    return n;
  }

  /** Once caught up, the index's totals must be the contract's own at the block read to; if not, it starts again. */
  async function verify(): Promise<"equal" | "rebuilt" | "unread"> {
    let chain: FounderTotals;
    try {
      chain = await totalsAt(BigInt(data.next - 1));
    } catch {
      return "unread";
    }
    const mine = totals();
    if (
      chain.sold === BigInt(mine.sold) &&
      chain.gifted === BigInt(mine.gifted) &&
      chain.used === BigInt(mine.made) &&
      chain.received === BigInt(mine.received) &&
      chain.withdrawn === BigInt(mine.withdrawn)
    )
      return "equal";
    process.stderr.write(
      `founder eggs: the index's totals are not the contract's at block ${data.next - 1}; reading again\n`,
    );
    data = fresh();
    rebuildByPet();
    save();
    return "rebuilt";
  }

  function totals() {
    return {
      sold: data.sold,
      gifted: data.gifted,
      made: Object.keys(data.founders).length,
      received: data.received,
      withdrawn: data.withdrawn,
    };
  }

  return {
    /**
     * Reads forward to the head less CONFIRMATIONS blocks, at most `maxWindows` windows; returns how many events were
     * added. Saves as it goes.
     */
    async catchUp(maxWindows = 400): Promise<number> {
      if (running) return 0;
      running = true;
      let added = 0;
      try {
        // the head as it is now: viem keeps a block number it has read for a few seconds
        lastHead = Number(await client.getBlockNumber({ cacheTime: 0 }));
        const head = lastHead - confirmations;
        let unsaved = 0;
        for (let i = 0; i < maxWindows && data.next <= head; i++) {
          const to = Math.min(head, data.next + WINDOW - 1);
          const n = await add(await logsIn(data.next, to), data.next, to);
          data.next = to + 1;
          added += n;
          unsaved++;
          if (n > 0 || unsaved >= SAVE_EVERY) {
            save();
            unsaved = 0;
          }
          await sleep(opts.paceMs ?? 400);
        }
        if (unsaved > 0) save();
        if (data.next > head && data.next > data.from) await verify();
        return added;
      } finally {
        running = false;
      }
    },
    /** The block read to (the deploy block less one before any read). */
    head: () => data.next - 1,
    /** The chain's head at the last catch-up. */
    chainHead: () => lastHead,
    /** Every founder, lowest number first, with when it was made and the egg it was made from. */
    founders(): Array<FounderMade & { number: number; at: number; egg: EggMade | null }> {
      return Object.entries(data.founders)
        .map(([egg, f]) => ({ ...f, number: Number(egg), at: data.times[f.block] ?? 0, egg: data.made[egg] ?? null }))
        .sort((a, b) => a.number - b.number);
    },
    /** A pet's founder number as the index has read it (0 when it has none, or the index has not reached it). */
    numberOf: (petId: string): number => byPet.get(petId) ?? 0,
    /** What the events add up to: eggs sold and given, founders made, OKB received and sent to the treasury (wei). */
    totals,
  };
}
export type FounderIndex = ReturnType<typeof createFounderIndex>;

/**
 * A wallet as the founders' wall shows it, as every page of the game does: its first six and last four characters, in
 * the checksummed form a wallet shows its own address in.
 */
export const shortWallet = (a: string) => {
  const c = getAddress(a);
  return `${c.slice(0, 6)}…${c.slice(-4)}`;
};
