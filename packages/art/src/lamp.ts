/**
 * Row M, the miner's lamp: a little miner's helmet with a headlamp, its glow the wallet's lifetime FAB mined (level 1
 * a dim lamp, 2 a lit one, 3 with rays, 4 bright with a halo). One piece, `lamp`, whose drawing follows the level the
 * game last read: setLampLevel registers the look at run time, so the pet wears the current glow everywhere it is
 * drawn without any screen knowing about levels.
 */
import { registerWearables, type Wearable } from "./wear";

const O = "#2B2140";
const HELMET = "#F2B233";
const SHADE = "#C98A1F";
/** the lens at each level, dim to bright */
const LENS = ["#5B5470", "#8C7A3E", "#FFD86B", "#FFE9A8", "#FFFFFF"] as const;
const RAY = ["", "", "", "#FFE27A", "#FFF6C8"] as const;

/** The lamp as drawn at a level (0 draws it unlit). */
export function lampWearable(level: number): Wearable {
  const l = Math.max(0, Math.min(4, Math.round(level)));
  const glow = l >= 4 ? ["..r..r.r..r..", ".r...rrr...r."] : l === 3 ? ["...r..r..r...", "......r......"] : [];
  return {
    id: "lamp",
    slot: "head",
    set: "miner",
    name: { en: "Miner's lamp", zh: "矿工灯" },
    rows: [
      ...glow,
      "....OOOOO....",
      "...OLLLLLO...",
      "..OOOOOOOOO..",
      ".OyyyyyyyyyO.",
      "OyyyyyyyyyyyO",
      "OsssssssssssO",
      "OOOOOOOOOOOOO",
    ],
    colors: { O, y: HELMET, s: SHADE, L: LENS[l] ?? LENS[0], ...(RAY[l] ? { r: RAY[l] } : {}) },
  };
}

/** The lamp's look from now on, at this level. */
export function setLampLevel(level: number): void {
  registerWearables([lampWearable(level)]);
}

// a lamp worn before its level is read is drawn lit, as the lowest earned level
setLampLevel(1);
