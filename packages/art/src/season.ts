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

/* ── Growing-up keepsakes (plan 47 A5) ─────────────────────────────────────────────────────────────────────────────── */

const LOCK_GOLD = "#FFC83D";
const LOCK_DEEP = "#C98A00";
const LOCK_LIGHT = "#FFF1B0";
const STRING = "#E5486C";

/**
 * The 长命锁 (longevity lock) for whoever made a pet's 百日 keepsake. It is worn in the face slot: a pendant hangs on a
 * red string under the chin, and the face slot is the only one placed from the body's own centre line and the eye
 * line (the head slot sits above the crown, the held slot beside the body), so the lock follows every line, stage and
 * form down the middle of the chest. Its top rows are clear, so it starts below the mouth of either face size.
 */
export const KEEPSAKE_WEARABLES: readonly Wearable[] = [
  {
    id: "longevity-lock",
    slot: "face",
    set: "keepsake",
    name: { en: "Longevity lock", zh: "长命锁" },
    rows: [
      "...........",
      "...........",
      "...........",
      "...........",
      "...........",
      "...........",
      "...........",
      "r.........r",
      ".r.......r.",
      "..rr.O.rr..",
      "....OyO....",
      "...OYYYO...",
      "..OYwYYYO..",
      "..OYYoYYO..",
      "...OYYYO...",
      "....OOO....",
    ],
    rowsSmall: [
      ".........",
      ".........",
      ".........",
      ".........",
      ".........",
      "r.......r",
      ".rr.O.rr.",
      "...OYO...",
      "..OYwYO..",
      "..OYoYO..",
      "...OOO...",
    ],
    colors: { O, r: STRING, y: LOCK_LIGHT, Y: LOCK_GOLD, w: LOCK_LIGHT, o: LOCK_DEEP },
  },
];

/** The keepsakes' own wardrobe set: the lock alone (no title: a set of one piece earns none). */
export const KEEPSAKE_SET = "keepsake";

/**
 * A keepsake's frame for the home (plan 47 A5): the frame is drawn here; its window (`P`) holds the portrait the chain
 * drew for that keepsake (Keepsakes.portraitOf), painted in by the game. One frame for each day, each in its colours:
 * 满月 red and gold, 百日 gold and peach, 周岁 jade.
 */
export interface KeepsakeFrame {
  id: string;
  day: 30 | 100 | 365;
  name: { en: string; zh: string };
  rows: readonly string[];
  colors: Record<string, string>;
  /** the window the portrait fills, in the frame's pixels */
  window: { x: number; y: number; w: number; h: number };
}

const frameRows = (corner: string): readonly string[] => [
  "OOOOOOOOOOOOOOOO",
  `O${corner}bbbbbbbbbbbb${corner}O`,
  "ObOOOOOOOOOOOObO",
  "ObOPPPPPPPPPPObO",
  "ObOPPPPPPPPPPObO",
  "ObOPPPPPPPPPPObO",
  "ObOPPPPPPPPPPObO",
  "ObOPPPPPPPPPPObO",
  "ObOPPPPPPPPPPObO",
  "ObOPPPPPPPPPPObO",
  "ObOPPPPPPPPPPObO",
  "ObOPPPPPPPPPPObO",
  "ObOPPPPPPPPPPObO",
  "ObOOOOOOOOOOOObO",
  `O${corner}bbbbbbbbbbbb${corner}O`,
  "OOOOOOOOOOOOOOOO",
  ".....OddddO.....",
  "....OddddddO....",
  "...OOOOOOOOOO...",
];

const FRAME_WINDOW = { x: 3, y: 3, w: 10, h: 10 } as const;

export const KEEPSAKE_FRAMES: readonly KeepsakeFrame[] = [
  {
    id: "frame-30",
    day: 30,
    name: { en: "Full-month portrait", zh: "满月照" },
    rows: frameRows("y"),
    colors: { O, b: RED, y: GOLD, P: "#FFF4DC", d: WOOD },
    window: FRAME_WINDOW,
  },
  {
    id: "frame-100",
    day: 100,
    name: { en: "Hundred-day portrait", zh: "百日照" },
    rows: frameRows("r"),
    colors: { O, b: GOLD, r: RED, P: "#FFF4DC", d: WOOD },
    window: FRAME_WINDOW,
  },
  {
    id: "frame-365",
    day: 365,
    name: { en: "First-birthday portrait", zh: "周岁照" },
    rows: frameRows("y"),
    colors: { O, b: "#4E9E6A", y: GOLD, P: "#FFF4DC", d: WOOD },
    window: FRAME_WINDOW,
  },
];
