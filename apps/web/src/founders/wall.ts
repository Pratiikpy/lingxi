/**
 * The founders' wall's answer from the server (services/api routes/founders.ts), checked field by field: a page shows
 * only what has the shape it expects, so an answer from a server out of step draws as "couldn't be read", never as a
 * half-drawn wall. Founders are sorted by number, each number once.
 */
import { zhText } from "../i18n/spaced";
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

/** A moment as the page shows it: the date and the time, in the reader's own clock and language. */
export const momentOf = (sec: number, lang: "en" | "zh"): string =>
  new Date(sec * 1000).toLocaleString(lang === "zh" ? "zh-CN" : "en", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

/**
 * The page's line on the sale, for each phase (HB1-5: on the holders' day it read "On sale until Dec 19", as if anyone
 * could buy). Null once the sale has closed.
 */
export function saleLine(sale: SaleView, lang: "en" | "zh"): string | null {
  const at = (sec: number) => momentOf(sec, lang);
  const zh = lang === "zh";
  if (sale.phase === "closed") return null;
  if (sale.left <= 0) return zh ? "创始蛋已经全部卖完了。" : "Every founder egg has been sold.";
  if (sale.phase === "before")
    return zh
      ? zhText`${at(sale.opens)} 开售；第一天只给 TapeOut 持有人。`
      : `The sale opens ${at(sale.opens)}; the first day is for TapeOut holders.`;
  if (sale.phase === "holders")
    return zh
      ? zhText`持有人日：到 ${at(sale.holderEnds)}，只有 TapeOut 持有人（Test1、矿机，或快照时的 BEM、FAB）能在游戏商店里买；之后人人都能买，到 ${at(sale.closes)} 结束。`
      : `Holders' day: until ${at(sale.holderEnds)}, only TapeOut holders (a Test1, a Rig, or BEM or FAB at the snapshot) can buy, in the game's shop; then everyone, until ${at(sale.closes)}.`;
  return zh
    ? zhText`在游戏的商店里发售，人人都能买，到 ${at(sale.closes)} 结束。`
    : `On sale to everyone in the game's shop until ${at(sale.closes)}.`;
}
