/**
 * The season passes' pieces (plan 47 A4, BUILD-STATUS 403): for each of the first two seasons an outfit set of three
 * (head, face, held) with its set title, and two home pieces. Drawn in the same format as Lingxi's own wearables
 * (wear.ts) and home decorations (@lingxi/world decor.ts), so they sit on every line, stage and adult form the same way.
 *
 * Kept apart from WEARABLES and DECOR: the game registers them where a season pass is owned.
 */

import type { Wearable } from "./wear";

const O = "#2B2140";

/** The sets the passes give, with the title worn by a pet in all three pieces. */
export const SEASON_SETS: Readonly<
  Record<string, { name: { en: string; zh: string }; title: { en: string; zh: string } }>
> = {
  "blossom-watcher": { name: { en: "Blossom", zh: "花开" }, title: { en: "Blossom watcher", zh: "赏花人" } },
  "lantern-bearer": { name: { en: "Lantern", zh: "灯笼" }, title: { en: "Lantern bearer", zh: "提灯人" } },
};

const PETAL = "#FFC2D4";
const PETAL_DEEP = "#FF8FAE";
const LEAF = "#4E9E6A";
const LEAF_LIGHT = "#7FCB8E";
const GOLD = "#FFC83D";
const RED = "#E5486C";
const RED_DEEP = "#B03A48";
const WOOD = "#7A5236";

export const SEASON_WEARABLES: readonly Wearable[] = [
  // ── Blossom: 赏花人 ──
  {
    id: "blossom-wreath",
    slot: "head",
    set: "blossom-watcher",
    name: { en: "Cherry blossom wreath", zh: "樱花环" },
    rows: [".OpO..OpO..OpO.", "OpwpOOpwpOOpwpO", ".OpOgGOpOGgOpO.", "..OGGgGGGgGGO..", "...OOOOOOOOO..."],
    colors: { O, p: PETAL, w: GOLD, G: LEAF, g: LEAF_LIGHT },
  },
  {
    id: "petal-nose",
    slot: "face",
    set: "blossom-watcher",
    name: { en: "Petal on the nose", zh: "鼻尖花瓣" },
    rows: ["............", "............", "............", ".....wq.....", "......q....."],
    rowsSmall: ["..........", "..........", ".....q....", "....wq...."],
    colors: { w: "#FFE6EE", q: PETAL_DEEP },
  },
  {
    id: "pinwheel",
    slot: "held",
    set: "blossom-watcher",
    name: { en: "Paper pinwheel", zh: "纸风车" },
    rows: [
      "Orr.OO.",
      "OrrOObO",
      ".OrObbO",
      "OOgyOO.",
      "Ogg.yyO",
      ".OO.yyO",
      "...s.O.",
      "...s...",
      "...s...",
      "...s...",
    ],
    colors: { O, r: RED, b: "#5BB8FF", g: LEAF_LIGHT, y: GOLD, s: WOOD },
  },
  // ── Lantern: 提灯人 ──
  {
    id: "lantern-hat",
    slot: "head",
    set: "lantern-bearer",
    name: { en: "Lantern hat", zh: "灯笼帽" },
    rows: [".....OyO.....", "...OOOyOOO...", "..OrhrRrrRO..", ".OrhrrRrrRrO.", "OyyyyyyyyyyyO", ".OOOOOOOOOOO."],
    colors: { O, y: GOLD, r: RED, R: RED_DEEP, h: "#FF8FAE" },
  },
  {
    id: "firefly-blush",
    slot: "face",
    set: "lantern-bearer",
    name: { en: "Firefly-glow blush", zh: "萤光腮红" },
    rows: ["............", "............", "w..........w", "............", "gG........Gg", ".g........g."],
    rowsSmall: ["..........", "w........w", "..........", "gG......Gg", ".g......g."],
    colors: { g: "#D8F56A", G: "#F6FFC2", w: "#FFF6B0" },
  },
  {
    id: "rabbit-lantern",
    slot: "held",
    set: "lantern-bearer",
    name: { en: "Rabbit lantern", zh: "兔子灯" },
    rows: [
      "...s...",
      "...s...",
      "OpOsOpO",
      "OpOOOpO",
      "OwwwwwO",
      "OwrwwrO",
      "OwwpwwO",
      ".OwwhO.",
      "OyO.OyO",
      ".O...O.",
    ],
    colors: { O, s: WOOD, p: PETAL_DEEP, w: "#FFF4DC", r: RED, h: "#FFD9A0", y: GOLD },
  },
];

/** A home piece in the decoration format (@lingxi/world Decor): pixel rows, each letter a colour, "." clear. */
export interface SeasonDecor {
  id: string;
  name: { en: string; zh: string };
  /** which pass gives it */
  set: string;
  rows: readonly string[];
  colors: Record<string, string>;
}

const OUT = "#2B2140";

export const SEASON_DECOR: readonly SeasonDecor[] = [
  {
    id: "blossom-vase",
    set: "blossom-watcher",
    name: { en: "Blossom branch vase", zh: "瓶插花枝" },
    rows: [
      "..p....p....",
      ".pyp..pyp...",
      "..pb...pb.p.",
      "....b..b.pyp",
      ".p...bb..bp.",
      "pyp..bb.b...",
      ".p.b.bbb....",
      "....bbb.....",
      "....ooo.....",
      "...ovVvo....",
      "..ovvVvvo...",
      ".ovVvvvVvo..",
      ".ovvVvVvvo..",
      "..ovvvvvo...",
      "...ooooo....",
    ],
    colors: { o: OUT, p: PETAL, y: GOLD, b: WOOD, v: "#EAF4FF", V: "#7FB0E0" },
  },
  {
    id: "wind-chime",
    set: "blossom-watcher",
    name: { en: "Wind chime", zh: "风铃" },
    rows: [
      "oooooooooo",
      "obbbbbbbbo",
      "oooooooobo",
      "..o....obo",
      ".ooo...obo",
      "ovwvo..obo",
      "ovvpo..obo",
      "ooooo..obo",
      "..y....obo",
      ".oqo...obo",
      ".oqo...obo",
      ".oqo...obo",
      ".ooo...obo",
      ".......obo",
      "....obbbbo",
      "....oooooo",
    ],
    colors: { o: OUT, b: WOOD, v: "#D8F0FF", w: "#FFFFFF", p: RED, y: GOLD, q: PETAL },
  },
  {
    id: "lantern-string",
    set: "lantern-bearer",
    name: { en: "Lantern string", zh: "灯笼串" },
    rows: [
      "ooooooooo",
      "obbbbbbbo",
      "obooooooo",
      "obo..oyo.",
      "obo.ohrro",
      "obo.ohrRo",
      "obo.orrRo",
      "obo..oyo.",
      "obo...y..",
      "obo..oyo.",
      "obo.ohrro",
      "obo.ohrRo",
      "obo.orrRo",
      "obo..oyo.",
      "obo...y..",
      "ooooo....",
    ],
    colors: { o: OUT, b: WOOD, y: GOLD, r: RED, R: RED_DEEP, h: "#FF8FAE" },
  },
  {
    id: "riddle-stand",
    set: "lantern-bearer",
    name: { en: "Lantern riddle stand", zh: "灯谜架" },
    rows: [
      "ooooooooooooooo",
      "oRRRRRRRRRRRRRo",
      "ooooooooooooooo",
      ".obo...o...obo.",
      ".obo..oyo..obo.",
      ".obo.ohrro.obo.",
      ".obo.ohrRo.obo.",
      ".obo.orrRo.obo.",
      ".obo..oyo..obo.",
      ".obo...y...obo.",
      ".ooooooooooooo.",
      ".obo.w.p.q.obo.",
      ".obo.w.p.q.obo.",
      ".obo.w...q.obo.",
      "ooooo.....ooooo",
    ],
    colors: { o: OUT, b: WOOD, y: GOLD, r: RED, R: RED_DEEP, h: "#FF8FAE", w: "#FFF4DC", p: PETAL, q: "#9FE0B5" },
  },
];

export const SEASON_WEARABLE: Readonly<Record<string, Wearable>> = Object.fromEntries(
  SEASON_WEARABLES.map((w) => [w.id, w]),
);

/** The season pieces as the map wearOverlay draws from, for a screen or a test that lends them. */
export const seasonPieces = (): ReadonlyMap<string, Wearable> => new Map(SEASON_WEARABLES.map((w) => [w.id, w]));
