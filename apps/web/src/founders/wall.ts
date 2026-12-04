/**
 * The founders' wall's answer from the server (services/api routes/founders.ts), checked field by field: a page shows
 * only what has the shape it expects, so an answer from a server out of step draws as "couldn't be read", never as a
 * half-drawn wall. Founders are sorted by number, each number once.
 */
export interface FounderEntry {
  number: number;
  petId: string;
  name: string;
  line: "gentle" | "bold" | "curious" | null;
  at: number;
  tx: string;
  hatched: boolean;
}

export interface SaleView {
  price: string;
  supply: number;
  left: number;
  opens: number;
  holderEnds: number;
  closes: number;
  phase: "before" | "holders" | "open" | "closed";
}

export interface FoundersAnswer {
  contract: string | null;
  sale: SaleView | null;
  founders: FounderEntry[];
}

const int = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const LINES = new Set(["gentle", "bold", "curious"]);
const PHASES = new Set(["before", "holders", "open", "closed"]);

function entry(v: unknown): FounderEntry | null {
  const f = v as Record<string, unknown> | null;
  if (!f || typeof f !== "object") return null;
  if (!int(f.number) || f.number < 1) return null;
  if (typeof f.petId !== "string" || !/^\d{1,20}$/.test(f.petId)) return null;
  if (typeof f.tx !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(f.tx)) return null;
  return {
    number: f.number,
    petId: f.petId,
    name: typeof f.name === "string" ? f.name : "",
    line: typeof f.line === "string" && LINES.has(f.line) ? (f.line as FounderEntry["line"]) : null,
    at: int(f.at) ? f.at : 0,
    tx: f.tx,
    hatched: f.hatched === true,
  };
}

function sale(v: unknown): SaleView | null {
  const s = v as Record<string, unknown> | null;
  if (!s || typeof s !== "object") return null;
  if (typeof s.price !== "string" || !/^\d{1,30}$/.test(s.price)) return null;
  if (![s.supply, s.left, s.opens, s.holderEnds, s.closes].every(int)) return null;
  if (typeof s.phase !== "string" || !PHASES.has(s.phase)) return null;
  return {
    price: s.price,
    supply: s.supply as number,
    left: s.left as number,
    opens: s.opens as number,
    holderEnds: s.holderEnds as number,
    closes: s.closes as number,
    phase: s.phase as SaleView["phase"],
  };
}

/** The wall from the server's answer, or null when the answer is not one. */
export function foundersFrom(j: unknown): FoundersAnswer | null {
  const a = j as Record<string, unknown> | null;
  if (!a || a.ok !== true || !Array.isArray(a.founders)) return null;
  const seen = new Set<number>();
  const founders = a.founders
    .map(entry)
    .filter((f): f is FounderEntry => !!f && !seen.has(f.number) && (seen.add(f.number), true))
    .sort((x, y) => x.number - y.number);
  return {
    contract: typeof a.contract === "string" ? a.contract : null,
    sale: sale(a.sale),
    founders,
  };
}
