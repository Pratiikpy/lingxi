/**
 * Whether the game plays against a deployment with the season pass or the keepsakes (plan 47 A4, A5), and the
 * courtyards' pictures. Kept tiny and apart from passes.ts and keepsakes.ts, so the first screens can ask without
 * fetching either: before the contracts are in the deployment record nothing of them shows and no code of theirs loads.
 */
import { create } from "zustand";
import { deployment } from "./network";

type WithPasses = { seasonPass?: string; keepsakes?: string } | undefined;

/**
 * Build-time constants (vite.config.ts `deploymentHas`): whether this build's deployment has the season pass and the
 * keepsakes. Every place that fetches their paid code tests them directly, so a build without the contracts drops that
 * code entirely.
 */
declare const __PASSES_ON__: boolean | undefined;
declare const __KEEPSAKES_ON__: boolean | undefined;
export const PASSES_BUILT = typeof __PASSES_ON__ !== "undefined" && __PASSES_ON__ === true;
export const KEEPSAKES_BUILT = typeof __KEEPSAKES_ON__ !== "undefined" && __KEEPSAKES_ON__ === true;

export const passesOn = (): boolean => PASSES_BUILT && !!(deployment as WithPasses)?.seasonPass;
export const keepsakesOn = (): boolean => KEEPSAKES_BUILT && !!(deployment as WithPasses)?.keepsakes;

/** The courtyards painted so far (apps/web/public/art/rooms/courtyard-*), each for day, evening and night. */
const PAINTED = ["blossom", "lantern", "harvest", "frost"] as const;

/** A season's courtyard pictures, or null for a season whose courtyard is not painted yet. */
export function courtyardBgs(
  season: string | null | undefined,
): { day: string; evening: string; night: string } | null {
  if (!season || !(PAINTED as readonly string[]).includes(season)) return null;
  const at = (t: string) => `art/rooms/courtyard-${season}/backgrounds/${t}.png`;
  return { day: at("day"), evening: at("evening"), night: at("night") };
}

/**
 * What the screen shows about the courtyard and the season's sheet: whether the home is seen from its courtyard, the
 * season sheet open, and a tab a sheet asked the game to open (a letter's button to the Pet page).
 */
export const useYardUi = create<{ inYard: boolean; seasonSheet: boolean; askTab: "me" | null }>(() => ({
  inYard: false,
  seasonSheet: false,
  askTab: null,
}));

/** The wallet a pass was last bought with or checked from on this device, read with the pets' wallets. */
export const PASS_WALLET_KEY = "lingxi.passWallet.v1";
export function passWallet(): string | null {
  try {
    const w = localStorage.getItem(PASS_WALLET_KEY);
    return w && /^0x[0-9a-f]{40}$/.test(w) ? w : null;
  } catch {
    return null;
  }
}

/**
 * Asking for the chain pieces to be read again after a pass is bought or a keepsake made (passes.ts, keepsakes.ts),
 * answered by chainDecor.ts, so the two never import each other.
 */
const askers = new Set<(wallet: string | null) => void>();
export function onPiecesAsked(f: (wallet: string | null) => void): () => void {
  askers.add(f);
  return () => askers.delete(f);
}
export const askPieces = (wallet: string | null): void => askers.forEach((f) => f(wallet));
