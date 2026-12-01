/**
 * Row M, the miner's lamp (BUILD-STATUS 400): a cosmetic whose glow is a wallet's lifetime FAB mined with FabX's
 * Proof-of-Design, read from the PoD contract's Claimed events on X Layer. The levels were set from the real spread of
 * every claiming wallet on 2026-12-02 (1,613 wallets): any claim lights it; 10 FAB (37% of miners), 200 FAB (11%) and
 * 2,000 FAB (1.7%) brighten it, so the top glow is rare but reachable. Never a power: nothing reads it but the drawing.
 */

/** FAB has 8 decimals. */
export const FAB_UNIT = 100_000_000n;

/** The FAB claimed (whole FAB) at which each level begins; level 1 is any claim at all. */
export const LAMP_STEPS = [10n, 200n, 2_000n] as const;

export type LampLevel = 0 | 1 | 2 | 3 | 4;

/** A wallet's lamp level from its lifetime FAB claimed, in FAB's smallest units. */
export function lampLevel(claimed: bigint): LampLevel {
  if (claimed <= 0n) return 0;
  let level: LampLevel = 1;
  for (const [i, whole] of LAMP_STEPS.entries()) if (claimed >= whole * FAB_UNIT) level = (i + 2) as LampLevel;
  return level;
}

/** FAB claimed as a person reads it: whole FAB in groups of three, up to two decimals, never rounded up past a line. */
export function fabText(claimed: bigint): string {
  const whole = claimed / FAB_UNIT;
  const cents = (claimed % FAB_UNIT) / (FAB_UNIT / 100n);
  const grouped = whole.toLocaleString("en-US");
  return cents === 0n ? grouped : `${grouped}.${cents.toString().padStart(2, "0").replace(/0$/, "")}`;
}

/** How much more FAB lights the next level, or null at the top. */
export function toNextLevel(claimed: bigint): bigint | null {
  const level = lampLevel(claimed);
  if (level === 0) return 1n;
  if (level === 4) return null;
  const line = LAMP_STEPS[level - 1];
  return line === undefined ? null : line * FAB_UNIT - claimed;
}
