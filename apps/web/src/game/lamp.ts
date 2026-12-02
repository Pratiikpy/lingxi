/**
 * Row M, the miner's lamp (BUILD-STATUS 400), client side: a wallet's lifetime FAB mined with FabX, as Lingxi's server
 * reads it from the PoD contract's Claimed events on X Layer (/api/lamp/:wallet). The reading is kept in the save with
 * the wallet and the block it was read to, read again once a day, and sets the lamp's glow everywhere the pet is drawn.
 * Nothing is signed: only the wallet's address is used. The on-chain copy reads the live site's index.
 */
import { create } from "zustand";
import { setLampLevel } from "@lingxi/art";
import { LINGXI_SITE } from "@lingxi/chain/site";
import type { LampLevel } from "@lingxi/game";
import { API_BASE } from "./apiBase";
import { now } from "./gameClock";
import { saveWrite } from "./saveRuntime";

const KEY = "lingxi.lamp.v1";
/** A reading this old is read again. */
export const LAMP_REREAD_MS = 24 * 3_600_000;
const READ_BASE = API_BASE || LINGXI_SITE;
/** FabX's PoD mining contract on X Layer: a reading naming another is not drawn. */
const POD = "0x4F6A2312D80753BdAFd35DDB1Bf4BB14C43F8265";

export interface LampReading {
  wallet: string;
  level: LampLevel;
  /** lifetime FAB claimed, in FAB's smallest units */
  claimed: string;
  fab: string;
  claims: number;
  last: Array<{ tx: string; block: number; amount: string }>;
  contract: string;
  readTo: number;
  caughtUp: boolean;
  /** when it was read (the game's clock) */
  at: number;
}

const ADDRESS = /^0x[0-9a-f]{40}$/i;
const TX = /^0x[0-9a-f]{64}$/i;

/**
 * A reading of the right shape, whatever brought it (the server, or a save): a level 0 to 4, whole numbers, the PoD
 * contract, the latest claims as transactions. Anything else is dropped rather than drawn, so a stale or damaged
 * reading can never break the Pet tab.
 */
export function soundReading(v: unknown): Omit<LampReading, "at"> | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Partial<LampReading>;
  if (typeof r.wallet !== "string" || !ADDRESS.test(r.wallet)) return null;
  if (typeof r.level !== "number" || !Number.isInteger(r.level) || r.level < 0 || r.level > 4) return null;
  if (typeof r.claimed !== "string" || !/^\d+$/.test(r.claimed)) return null;
  if (typeof r.fab !== "string" || typeof r.contract !== "string" || r.contract.toLowerCase() !== POD.toLowerCase())
    return null;
  if (!Number.isSafeInteger(r.claims) || !Number.isSafeInteger(r.readTo) || typeof r.caughtUp !== "boolean")
    return null;
  if (!Array.isArray(r.last)) return null;
  const last = r.last.filter(
    (c): c is LampReading["last"][number] =>
      !!c &&
      typeof c.tx === "string" &&
      TX.test(c.tx) &&
      Number.isSafeInteger(c.block) &&
      /^\d+$/.test(String(c.amount)),
  );
  return {
    wallet: r.wallet.toLowerCase(),
    level: r.level as LampLevel,
    claimed: r.claimed,
    fab: r.fab,
    claims: r.claims as number,
    last,
    contract: r.contract,
    readTo: r.readTo as number,
    caughtUp: r.caughtUp,
  };
}

function load(): LampReading | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<LampReading> | null;
    const r = soundReading(v);
    return r && v && typeof v.at === "number" ? { ...r, at: v.at } : null;
  } catch {
    return null;
  }
}

/** Reads a wallet's mining from the server; null when it cannot be read. */
export async function readLamp(wallet: string): Promise<Omit<LampReading, "at"> | null> {
  try {
    if (!ADDRESS.test(wallet)) return null;
    const r = await fetch(`${READ_BASE}/api/lamp/${encodeURIComponent(wallet)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) return null;
    const v = (await r.json()) as { ok?: boolean };
    return v.ok ? soundReading(v) : null;
  } catch {
    return null;
  }
}

interface LampState {
  reading: LampReading | null;
  /** reads `wallet` now; keeps the reading (and the glow) when it answers; false when it could not */
  read: (wallet: string) => Promise<boolean>;
  /** reads again the kept wallet when its reading is a day old */
  refresh: () => Promise<void>;
  forget: () => void;
}

export const useLamp = create<LampState>((set, get) => {
  const held = load();
  if (held) setLampLevel(held.level);
  return {
    reading: held,
    read: async (wallet) => {
      const r = await readLamp(wallet);
      if (!r) return false;
      const reading: LampReading = { ...r, at: now() };
      setLampLevel(reading.level);
      try {
        saveWrite(KEY, JSON.stringify(reading));
      } catch {
        // private mode: the reading lasts for this visit
      }
      set({ reading });
      return true;
    },
    refresh: async () => {
      const r = get().reading;
      if (r && now() - r.at >= LAMP_REREAD_MS) await get().read(r.wallet);
    },
    forget: () => {
      try {
        saveWrite(KEY, "null");
      } catch {
        // private mode: forgotten for this visit
      }
      setLampLevel(1);
      set({ reading: null });
    },
  };
});
