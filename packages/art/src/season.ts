/**
 * The season passes' pieces (plan 47 A4, BUILD-STATUS 403): for each of the four seasons an outfit set of three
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
  "harvest-hand": { name: { en: "Harvest", zh: "丰收" }, title: { en: "Harvest hand", zh: "丰收人" } },
  "snow-walker": { name: { en: "Frost", zh: "霜雪" }, title: { en: "Snow walker", zh: "踏雪人" } },
};

/** Each season's pass set, by the season's id (packages/game worldSeason.ts, the contract's order). */
export const SEASON_SET_OF: Readonly<Record<"blossom" | "lantern" | "harvest" | "frost", string>> = {
  blossom: "blossom-watcher",
  lantern: "lantern-bearer",
  harvest: "harvest-hand",
  frost: "snow-walker",
};

const PETAL = "#FFC2D4";
const PETAL_DEEP = "#FF8FAE";
const LEAF = "#4E9E6A";
const LEAF_LIGHT = "#7FCB8E";
const GOLD = "#FFC83D";
const RED = "#E5486C";
const RED_DEEP = "#B03A48";
const WOOD = "#7A5236";
const STRAW = "#F2CF73";
const STRAW_DEEP = "#D9A441";
const STRAW_LIGHT = "#FFE9A8";
const WHEAT = "#E8B84A";
const WHEAT_DEEP = "#B9822E";
const STALK = "#C9A05A";
const WICKER = "#B07A45";
const SNOW = "#FFFFFF";
const SNOW_SHADE = "#D6E4F5";
const HAW = "#D8344A";
const HAW_DEEP = "#9E2238";
const SUGAR = "#FFF4DC";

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
  // ── Harvest: 丰收人 ──
  {
    // a farmer's conical straw hat (斗笠), so it reads apart from the picnic set's round sunhat
    id: "straw-hat",
    slot: "head",
    set: "harvest-hand",
    name: { en: "Straw hat", zh: "草帽" },
    rows: [
      ".......O.......",
      "......OlO......",
      ".....OlyYO.....",
      "....OlyYyYO....",
      "...OlyYyYyYO...",
      "..OyYyYyYyYyO..",
      "OOrrrrrrrrrrrOO",
      "OyYyYyYyYyYyYyO",
      ".OOOOOOOOOOOOO.",
    ],
    colors: { O, y: STRAW, Y: STRAW_DEEP, l: STRAW_LIGHT, r: RED },
  },
  {
    // a wheat stalk chewed in the corner of the mouth, its ear out over the pet's left cheek, clear of the held piece
    id: "wheat-sprig",
    slot: "face",
    set: "harvest-hand",
    name: { en: "Wheat sprig", zh: "麦穗" },
    rows: [
      "w.w.................",
      "wwW.................",
      ".wWw................",
      "..Wws...............",
      "....s...............",
      ".....ss.............",
      ".......s............",
    ],
    rowsSmall: [
      "w.w...............",
      "wwW...............",
      ".wWs..............",
      "...ss.............",
      ".....s............",
    ],
    colors: { w: WHEAT, W: WHEAT_DEEP, s: STALK },
  },
  {
    id: "apple-basket",
    slot: "held",
    set: "harvest-hand",
    name: { en: "Apple basket", zh: "苹果篮" },
    rows: ["..OOO..", ".O...O.", "O.g...O", "OrhOrhO", "OrrOrrO", "OkKkKkO", "OKkKkKO", ".OOOOO."],
    colors: { O, r: RED, h: "#FFB0C0", g: LEAF_LIGHT, k: WICKER, K: WOOD },
  },
  // ── Frost: 踏雪人 ──
  {
    id: "earmuffs",
    slot: "head",
    set: "snow-walker",
    name: { en: "Earmuffs", zh: "耳罩" },
    rows: [
      "....OOOOOOO....",
      "..OOrrrrrrrOO..",
      ".OrOO.....OOrO.",
      "OwwwO.....OwwwO",
      "OwwsO.....OwwsO",
      "OwssO.....OwssO",
      ".OOO.......OOO.",
    ],
    colors: { O, r: RED, w: SNOW, s: SNOW_SHADE },
  },
  {
    id: "red-nose",
    slot: "face",
    set: "snow-walker",
    name: { en: "Cold red nose", zh: "红鼻头" },
    rows: ["............", "............", "............", ".....wr.....", ".....rR.....", "p..........p"],
    rowsSmall: ["..........", "..........", "....wr....", "p...rR...p"],
    colors: { r: "#F0485A", R: "#C42E48", w: "#FFD0D6", p: "#FFB0C4" },
  },
  {
    id: "candied-haws",
    slot: "held",
    set: "snow-walker",
    name: { en: "Candied haws", zh: "冰糖葫芦" },
    rows: ["..s..", ".OOO.", "OrwrO", "OrrRO", ".OOO.", "OrwrO", "OrrRO", ".OOO.", "OrwrO", "OrrRO", ".OsO.", "..s.."],
    colors: { O, r: HAW, R: HAW_DEEP, w: SUGAR, s: WICKER },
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
  {
    id: "haystack",
    set: "harvest-hand",
    name: { en: "Haystack", zh: "干草垛" },
    rows: [
      ".....oooo.....",
      "...ooyYyyoo...",
      "..oyYyyYyyYo..",
      ".oyyYyyyYyyyo.",
      ".oYyyyYyyyYyo.",
      "oyyYyyyyYyyyyo",
      "oyYyyYyyyyYyyo",
      "orrrrrrrrrrrro",
      "oyyYyyyYyyyYyo",
      "oYyyyYyyyyyyYo",
      "oyYyyyyYyyYyyo",
      ".oooooooooooo.",
    ],
    colors: { o: OUT, y: STRAW, Y: STRAW_DEEP, r: RED_DEEP },
  },
  {
    id: "scarecrow",
    set: "harvest-hand",
    name: { en: "Scarecrow", zh: "稻草人" },
    rows: [
      "......o......",
      ".....oyo.....",
      "....oyYyo....",
      "..ooooooooo..",
      "....osssso...",
      "....oseseo...",
      "....osssso...",
      "oooooooooooo.",
      "ywbbbbbbbbwy.",
      "oooobpbbbooo.",
      "...obbbbbo...",
      "...obbpbbo...",
      "....ooooo....",
      ".....odo.....",
      ".....odo.....",
      "....ooooo....",
    ],
    colors: { o: OUT, y: STRAW, Y: STRAW_DEEP, s: "#E6CFA0", e: OUT, b: "#5B8FD6", p: RED, w: STRAW_DEEP, d: WOOD },
  },
  {
    // a lantern built of snowballs (雪灯), a candle glowing in its window
    id: "snow-lantern",
    set: "snow-walker",
    name: { en: "Snow lantern", zh: "雪灯" },
    rows: [
      "....ooo....",
      "...owwwo...",
      "...owwso...",
      "..ooooooo..",
      ".owwwwwwso.",
      ".owwooowso.",
      ".owoyYyoso.",
      ".owoYgYoso.",
      ".owwooowso.",
      "..ooooooo..",
      ".owwwwwwwso",
      "owwwwwwwwso",
      "owwwwwwwsso",
      ".ooooooooo.",
    ],
    colors: { o: OUT, w: SNOW, s: SNOW_SHADE, y: GOLD, Y: "#FFF1B0", g: "#FF8A3D" },
  },
  {
    id: "little-sled",
    set: "snow-walker",
    name: { en: "Little sled", zh: "小雪橇" },
    rows: [
      "...oooooo.......",
      "...ogrrgo.......",
      "...orrrro.......",
      "..ogggggggo.....",
      "oooooooooooooo..",
      "obbBbbBbbBbbbo.s",
      "oooooooooooooos.",
      ".or.......or.s..",
      "orrrrrrrrrrrrro.",
      ".oooooooooooooo.",
    ],
    colors: { o: OUT, b: WICKER, B: WOOD, r: RED, g: GOLD, s: STALK },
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
