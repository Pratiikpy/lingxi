/**
 * GET /api/founders (plan 47, A3): the founder-egg sale as the contract has it now, and the founders' wall, every pet
 * made a founder with its number, name, line, when and in which transaction, and the egg it came from. The sale is read
 * from FounderEggs' `saleState`, the wall from the index of its events (founders.ts); names come from PetLook and lines
 * from the registry, both remembered. Before the contract is deployed the answer is the same shape, empty: no sale, no
 * founders, so a page never has to tell an error from a sale that has not started.
 */

import type { Hono } from "hono";
import type { Address } from "viem";
import type { FounderSale } from "@lingxi/chain";
import { type EggWay, type FounderIndex, shortWallet } from "../founders";

/** How long a reading of the sale is kept: its counts move with each purchase, its phase with the clock. */
export const SALE_TTL_MS = 15_000;
/** How long a pet's name is kept, as the family tree keeps it. */
const NAME_TTL_MS = 10 * 60_000;
/** Names read per request at most, eight at a time. */
const NAMES_PER_READ = 50;
const LINES = ["gentle", "bold", "curious"] as const;

export interface FounderReads {
  /** FounderEggs' address, or null before it is deployed */
  contract: Address | null;
  index: Pick<FounderIndex, "founders" | "head"> | null;
  sale: () => Promise<FounderSale | null>;
  /** a pet's name as PetLook has it */
  nameOf?: (petId: string) => Promise<string>;
  /** a pet's line on the registry (0 gentle, 1 bold, 2 curious) */
  lineOf?: (petId: string) => Promise<number>;
  now?: () => number;
}

/** The sale as it is served: OKB in wei as a decimal string, times in unix seconds. */
export interface SaleView {
  price: string;
  supply: number;
  reserve: number;
  perWallet: number;
  sold: number;
  gifted: number;
  used: number;
  left: number;
  opens: number;
  holderEnds: number;
  closes: number;
  phase: FounderSale["phase"];
}

export interface FounderEntry {
  number: number;
  petId: string;
  name: string;
  line: (typeof LINES)[number] | null;
  /** when it became a founder (unix seconds), the block and the transaction */
  at: number;
  block: number;
  tx: string;
  /** hatched from the egg, or a kept pet crowned with it */
  hatched: boolean;
  /** the wallet that used the egg, shortened as every page shows a wallet */
  owner: string;
  /** how the egg was minted and in which transaction; null when the index has not read its mint */
  egg: { way: EggWay; tx: string } | null;
}

const saleView = (s: FounderSale): SaleView => ({ ...s, price: s.price.toString() });

export function withFounders(app: Hono, reads: FounderReads): Hono {
  const now = reads.now ?? Date.now;
  let sale: { at: number; view: SaleView | null } | null = null;
  let saleReading: Promise<void> | null = null;
  const names = new Map<string, { name: string; at: number }>();
  const lines = new Map<string, number>();
  // one refresh at a time, whoever asks: requests arriving during it wait for the same one (A52)
  let refreshing: Promise<void> | null = null;

  const readSale = () =>
    (saleReading ??= reads
      .sale()
      .then((s) => void (sale = { at: now(), view: s ? saleView(s) : null }))
      // the chain not answering keeps the last reading; with none the sale is shown as unknown (null)
      .catch(() => undefined)
      .finally(() => (saleReading = null)));

  const refreshPets = async (ids: string[]) => {
    const { nameOf, lineOf } = reads;
    if (nameOf) {
      const stale = ids.filter((id) => (names.get(id)?.at ?? 0) < now() - NAME_TTL_MS).slice(0, NAMES_PER_READ);
      for (let i = 0; i < stale.length; i += 8)
        await Promise.all(
          stale.slice(i, i + 8).map(async (id) => {
            const name = await nameOf(id).catch(() => names.get(id)?.name ?? "");
            names.set(id, { name, at: now() });
          }),
        );
    }
    if (lineOf) {
      // a pet's line never changes: each is read once
      const unknown = ids.filter((id) => !lines.has(id)).slice(0, NAMES_PER_READ);
      for (let i = 0; i < unknown.length; i += 8)
        await Promise.all(
          unknown.slice(i, i + 8).map(async (id) => {
            // an unread line is shown as unknown (null) and read again on the next request
            const line = await lineOf(id).catch(() => null);
            if (line !== null && LINES[line] !== undefined) lines.set(id, line);
          }),
        );
    }
  };

  // the built answer, kept until the index moves, the sale is read again, or a name or line is learned
  let built: { key: string; text: string } | null = null;

  app.get("/api/founders", async (c) => {
    c.header("Cache-Control", "public, max-age=30");
    c.header("access-control-allow-origin", "*");
    if (!reads.contract) return c.json({ ok: true, contract: null, indexedTo: null, sale: null, founders: [] });
    if (!sale || now() - sale.at >= SALE_TTL_MS) await readSale();
    const made = reads.index?.founders() ?? [];
    refreshing ??= refreshPets(made.map((f) => f.petId)).finally(() => (refreshing = null));
    await refreshing;
    const founders: FounderEntry[] = made.map((f) => {
      const line = lines.get(f.petId);
      return {
        number: f.number,
        petId: f.petId,
        name: names.get(f.petId)?.name ?? "",
        line: (line === undefined ? undefined : LINES[line]) ?? null,
        at: f.at,
        block: f.block,
        tx: f.tx,
        hatched: f.hatched,
        owner: shortWallet(f.owner),
        egg: f.egg ? { way: f.egg.way, tx: f.egg.tx } : null,
      };
    });
    const indexedTo = reads.index ? reads.index.head() : null;
    const key = `${indexedTo}:${sale?.at ?? 0}:${founders.map((f) => `${f.name}:${f.line}`).join("|")}`;
    if (built?.key !== key)
      built = {
        key,
        text: JSON.stringify({ ok: true, contract: reads.contract, indexedTo, sale: sale?.view ?? null, founders }),
      };
    c.header("content-type", "application/json; charset=utf-8");
    return c.body(built.text);
  });
  return app;
}
