/**
 * Founder eggs (BUILD-STATUS 402, plan 47 A3): the dawn-colour comparison sheets and their numbers.
 *
 * Three directions are kept here so they can be re-rendered side by side at any time:
 *   A  pearl body with a gold accent and trace
 *   B  a deeper jewel tone of each line's own colour, a pale dawn highlight
 *   C  the line's own colour with a rose-gold outline, trace and accent
 * The chosen one ships from src/founder.ts; it is drawn here as "SHIP" so the sheets always show what ships.
 *
 * Run: pnpm --filter @lingxi/art exec tsx scripts/founder-sheets.ts
 * Writes PNG sheets and metrics.json to tapeout/research/run/founder_art/.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import { BUILDER_WEARABLES, MARS, SILICON } from "../src/builders";
import type { Expression } from "../src/faces";
import { FOUNDER_OF, FOUNDER_SHELL } from "../src/founder";
import { FLY, drawFly } from "../src/fly";
import { CORAL, LILAC, MINT, NIGHT, PEACH, SHELL, SKY, SUNNY } from "../src/palettes";
import { FORMS, type Form, type Line, SIZE, drawEgg, drawPet } from "../src/pets";
import { type Palette, type PixelCanvas, hexToRgba, toRgba } from "../src/pixel";
import { CAT, CAT_H, CAT_W, drawCat } from "../src/residents";
import { type Outfit, paintOverlay, registerWearables, wearOverlay } from "../src/wear";
import { deltaE00, wcagContrast } from "../src/founder";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, "../../../../research/run/founder_art");
const WEB = resolve(HERE, "../../../apps/web/public");
mkdirSync(OUT, { recursive: true });
registerWearables(BUILDER_WEARABLES);

/* ── the directions ──────────────────────────────────────────────────────── */

const ink = { e: "#2B2140", w: "#FFFFFF", p: "#FF6F8E", s: "#2B214033" };
type LinePal = Record<Line, Palette>;
interface Direction {
  id: string;
  name: string;
  of: LinePal;
  shell: Palette;
}

/** A: pearl. The body is pearl tinted toward the line; the outline keeps the line's own dark; gold trace and accent. */
const GOLD = { x: "#EDB233", X: "#B57E14", t: "#E3A21E" };
const A: Direction = {
  id: "A",
  name: "PEARL + GOLD",
  of: {
    gentle: {
      ...ink,
      ...GOLD,
      O: "#8A3442",
      o: "#CC6670",
      D: "#E2928A",
      d: "#F2B6AA",
      m: "#FFDAD0",
      l: "#FFEEE8",
      h: "#FFFFFF",
      b: "#FF7F9C",
      n: "#FF6A4A",
    },
    bold: {
      ...ink,
      ...GOLD,
      O: "#83520F",
      o: "#C88A2E",
      D: "#E4AE58",
      d: "#F4D08A",
      m: "#FFEBBC",
      l: "#FFF7E2",
      h: "#FFFFFF",
      b: "#FF8C70",
      n: "#2F7FD6",
    },
    curious: {
      ...ink,
      ...GOLD,
      O: "#284C82",
      o: "#5F8CC8",
      D: "#94B4E0",
      d: "#BED6F2",
      m: "#E0EEFF",
      l: "#F3F8FF",
      h: "#FFFFFF",
      b: "#FF8FAE",
      n: "#FF6A4A",
    },
  },
  shell: {
    ...ink,
    ...GOLD,
    O: "#6E5168",
    o: "#B39AB0",
    D: "#D8C8DA",
    d: "#ECE2EE",
    m: "#FAF6FB",
    l: "#FFFFFF",
    h: "#FFFFFF",
    b: "#FF9DB6",
    n: "#2F7FD6",
  },
};

/** B: jewel. Each line's own hue, deeper; shades walk toward dawn violet and the highlight is pale dawn gold. */
const B: Direction = {
  id: "B",
  name: "JEWEL + DAWN",
  of: {
    gentle: {
      ...ink,
      O: "#5A1436",
      o: "#A62E5A",
      D: "#9E2856",
      d: "#CF3E66",
      m: "#F05A7A",
      l: "#FF8E96",
      h: "#FFE6C8",
      b: "#FFC2CC",
      x: "#FFD25E",
      X: "#D99A1C",
      t: "#FFC93C",
      n: "#FFE6C8",
      p: "#FFA6BC",
    },
    bold: {
      ...ink,
      O: "#5E2A0E",
      o: "#B05A10",
      D: "#B04A1C",
      d: "#DE7414",
      m: "#F79A18",
      l: "#FFC24A",
      h: "#FFF1C4",
      b: "#FF6F5E",
      x: "#E0433C",
      X: "#A0283A",
      t: "#D8344A",
      n: "#FFF1C4",
    },
    curious: {
      ...ink,
      O: "#142A66",
      o: "#2A58B0",
      D: "#2C48A8",
      d: "#3270D8",
      m: "#4A94F2",
      l: "#86C0FF",
      h: "#EAF4FF",
      b: "#FFA8C4",
      x: "#FFD25E",
      X: "#D99A1C",
      t: "#FFC93C",
      n: "#FFB0A0",
    },
  },
  shell: {
    ...ink,
    O: "#4A1F4E",
    o: "#8A4486",
    D: "#8C4E9C",
    d: "#D46A9C",
    m: "#FF8A88",
    l: "#FFB496",
    h: "#FFE6B8",
    b: "#FFB3C2",
    x: "#FFE27A",
    X: "#F0A81E",
    t: "#FFD25E",
    n: "#2F7FD6",
  },
};

/** C: rose gold. The line's own body colours; outline, trace and accent in rose gold. */
const RG = { O: "#7E3E48", o: "#E7AE9F", x: "#F1BCAE", X: "#B06F68", t: "#FBD9CB", n: "#B06F68" };
const C: Direction = {
  id: "C",
  name: "LINE + ROSE GOLD",
  of: {
    gentle: { ...CORAL, ...RG, h: "#FFE4D8" },
    bold: { ...SUNNY, ...RG, h: "#FFF3D6" },
    curious: { ...SKY, ...RG, h: "#F2F6FF" },
  },
  shell: { ...SHELL, ...RG, D: "#E2BDB6", d: "#F0D6CE", m: "#FFF0EA", l: "#FFF9F5" },
};

const SHIP: Direction = { id: "SHIP", name: "SHIPPED (SRC/FOUNDER.TS)", of: FOUNDER_OF, shell: FOUNDER_SHELL };
const DIRECTIONS: readonly Direction[] = [A, B, C, SHIP];

const ORDINARY: LinePal = { gentle: CORAL, bold: SUNNY, curious: SKY };
const LINES: readonly Line[] = ["gentle", "bold", "curious"];
const STAGES = ["baby", "child", "teen", "adult"] as const;
const GILDED: Palette = { ...SHELL, O: "#7A4E1A", o: "#B07A2A", D: "#E0A93A", d: "#F5C85A", m: "#FFE39A" };
const CREAM = "#FFF7E8";
const DARK_PAGE = "#1B1630";
const DARK_CARD = "#231C3D";

/* ── a tiny 3x5 pixel font for labels ────────────────────────────────────── */

const GLYPH: Record<string, string> = {
  A: "010101111101101",
  B: "110101110101110",
  C: "011100100100011",
  D: "110101101101110",
  E: "111100110100111",
  F: "111100110100100",
  G: "011100101101011",
  H: "101101111101101",
  I: "111010010010111",
  J: "001001001101010",
  K: "101101110101101",
  L: "100100100100111",
  M: "101111111101101",
  N: "110101101101101",
  O: "010101101101010",
  P: "110101110100100",
  Q: "010101101110011",
  R: "110101110101101",
  S: "011100010001110",
  T: "111010010010010",
  U: "101101101101111",
  V: "101101101101010",
  W: "101101111111101",
  X: "101101010101101",
  Y: "101101010010010",
  Z: "111001010100111",
  "0": "111101101101111",
  "1": "010110010010111",
  "2": "110001010100111",
  "3": "110001010001110",
  "4": "101101111001001",
  "5": "111100110001110",
  "6": "011100111101111",
  "7": "111001010010010",
  "8": "111101111101111",
  "9": "111101111001110",
  " ": "000000000000000",
  "-": "000000111000000",
  ".": "000000000000010",
  "/": "001001010100100",
  ":": "000010000010000",
  "#": "101111101111101",
  "(": "010100100100010",
  ")": "010001001001010",
  "+": "000010111010000",
  "%": "101001010100101",
  "=": "000111000111000",
  ">": "100010001010100",
  "<": "001010100010001",
};

/* ── an RGBA image to compose sheets on ──────────────────────────────────── */

class Img {
  readonly data: Uint8Array;
  constructor(
    readonly w: number,
    readonly h: number,
    bg = CREAM,
  ) {
    this.data = new Uint8Array(w * h * 4);
    this.fill(0, 0, w, h, bg);
  }
  fill(x0: number, y0: number, w: number, h: number, hex: string, alpha = 1): void {
    const [r, g, b, a8] = hexToRgba(hex);
    const a = (a8 / 255) * alpha;
    for (let y = Math.max(0, y0); y < Math.min(this.h, y0 + h); y++)
      for (let x = Math.max(0, x0); x < Math.min(this.w, x0 + w); x++) this.blend(x, y, r, g, b, a);
  }
  blend(x: number, y: number, r: number, g: number, b: number, a: number): void {
    const i = (y * this.w + x) * 4;
    this.data[i] = Math.round(r * a + (this.data[i] ?? 0) * (1 - a));
    this.data[i + 1] = Math.round(g * a + (this.data[i + 1] ?? 0) * (1 - a));
    this.data[i + 2] = Math.round(b * a + (this.data[i + 2] ?? 0) * (1 - a));
    this.data[i + 3] = 255;
  }
  /** Paint RGBA pixels (w by h) at (ox, oy), scaled by a whole number. */
  blit(src: Uint8ClampedArray | Uint8Array, w: number, h: number, ox: number, oy: number, scale = 1): void {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const s = (y * w + x) * 4;
        const a = (src[s + 3] ?? 0) / 255;
        if (a === 0) continue;
        for (let j = 0; j < scale; j++)
          for (let i = 0; i < scale; i++) {
            const X = ox + x * scale + i;
            const Y = oy + y * scale + j;
            if (X >= 0 && Y >= 0 && X < this.w && Y < this.h)
              this.blend(X, Y, src[s] ?? 0, src[s + 1] ?? 0, src[s + 2] ?? 0, a);
          }
      }
  }
  text(s: string, x: number, y: number, hex: string, size = 2): void {
    let cx = x;
    for (const ch of s.toUpperCase()) {
      const g = GLYPH[ch] ?? "000000000000000";
      for (let j = 0; j < 5; j++)
        for (let i = 0; i < 3; i++) if (g[j * 3 + i] === "1") this.fill(cx + i * size, y + j * size, size, size, hex);
      cx += 4 * size;
    }
  }
  save(file: string): string {
    const png = new PNG({ width: this.w, height: this.h });
    png.data.set(this.data);
    const path = resolve(OUT, file);
    writeFileSync(path, PNG.sync.write(png));
    return path;
  }
}

/** A drawn sprite (with an optional outfit) as 1x RGBA. */
function sprite(c: PixelCanvas, pal: Palette, overlay?: Parameters<typeof paintOverlay>[2]): Uint8ClampedArray {
  const rgba = toRgba(c, pal, 1);
  if (overlay) paintOverlay(rgba, c.w, overlay);
  return rgba;
}

function pet(
  line: Line,
  stage: (typeof STAGES)[number],
  pal: Palette,
  expression: Expression,
  lit = false,
  form?: Form,
  outfit?: Outfit,
) {
  const c = drawPet(line, stage, { expression, lit, form });
  return sprite(c, pal, outfit ? wearOverlay(c, line, stage, outfit, 0, form) : undefined);
}

const written: string[] = [];

/* ── sheet 1: every line × stage × four faces, ordinary beside founder ───── */

const FACES: readonly [Expression, boolean, string][] = [
  ["neutral", false, "NEUTRAL"],
  ["happy", false, "HAPPY"],
  ["sparkly", true, "SPARKLY LIT"],
  ["sleepy", false, "SLEEPY"],
];

function sheetStages(d: Direction): void {
  const S = 3;
  const cell = SIZE * S + 8;
  const left = 120;
  const top = 60;
  const img = new Img(left + cell * 8 + 24, top + cell * 12 + 8);
  img.text(`${d.id}  ${d.name}: STAGES AND FACES  (LEFT ORDINARY, RIGHT FOUNDER)  X3`, 8, 8, "#2B2140");
  FACES.forEach(([, , label], k) => {
    img.text(label, left + k * cell, 36, "#5B4E73");
    img.text(label, left + (k + 4) * cell + 16, 36, "#5B4E73");
  });
  img.fill(left + cell * 4 + 4, top, 4, cell * 12, "#2B2140", 0.25);
  LINES.forEach((line, li) =>
    STAGES.forEach((stage, si) => {
      const row = li * 4 + si;
      const y = top + row * cell;
      img.text(`${line}`, 8, y + 50, "#2B2140");
      img.text(stage, 8, y + 66, "#5B4E73");
      FACES.forEach(([e, lit], k) => {
        img.blit(pet(line, stage, ORDINARY[line], e, lit), SIZE, SIZE, left + k * cell, y, S);
        img.blit(pet(line, stage, d.of[line], e, lit), SIZE, SIZE, left + (k + 4) * cell + 16, y, S);
      });
    }),
  );
  written.push(img.save(`${d.id}-1-stages-faces.png`));
}

/* ── sheet 2: the five adult forms ───────────────────────────────────────── */

function sheetForms(d: Direction): void {
  const S = 3;
  const cell = SIZE * S + 8;
  const left = 120;
  const top = 40;
  const img = new Img(left + cell * 5 + 8, top + cell * 6 + 8);
  img.text(`${d.id}  ${d.name}: ADULT FORMS  (ORDINARY ABOVE FOUNDER)  X3`, 8, 8, "#2B2140");
  LINES.forEach((line, li) => {
    img.text(line, 8, top + li * 2 * cell + 60, "#2B2140");
    img.text("ordinary", 8, top + li * 2 * cell + 76, "#5B4E73");
    img.text("founder", 8, top + (li * 2 + 1) * cell + 60, "#B34624");
    FORMS.forEach((form, k) => {
      img.blit(
        pet(line, "adult", ORDINARY[line], "happy", false, form),
        SIZE,
        SIZE,
        left + k * cell,
        top + li * 2 * cell,
        S,
      );
      img.blit(
        pet(line, "adult", d.of[line], "happy", false, form),
        SIZE,
        SIZE,
        left + k * cell,
        top + (li * 2 + 1) * cell,
        S,
      );
    });
  });
  written.push(img.save(`${d.id}-2-forms.png`));
}

/* ── sheet 3: six wearables on adults ────────────────────────────────────── */

const OUTFITS: readonly Outfit[] = [
  { head: "sunhat" },
  { head: "crown", face: "shades" },
  { head: "beanie", held: "flag" },
  { face: "glasses", held: "sunflower" },
  { head: "bow", face: "hearts", held: "balloon" },
  { head: "charm", held: "lantern" },
];

function sheetWear(d: Direction): void {
  const S = 3;
  const cell = SIZE * S + 8;
  const left = 120;
  const top = 40;
  const img = new Img(left + cell * 6 + 8, top + cell * 3 + 8);
  img.text(`${d.id}  ${d.name}: SIX OUTFITS ON FOUNDER ADULTS  X3`, 8, 8, "#2B2140");
  LINES.forEach((line, li) => {
    img.text(line, 8, top + li * cell + 66, "#2B2140");
    OUTFITS.forEach((o, k) =>
      img.blit(
        pet(line, "adult", d.of[line], "neutral", k % 2 === 0, undefined, o),
        SIZE,
        SIZE,
        left + k * cell,
        top + li * cell,
        S,
      ),
    );
  });
  written.push(img.save(`${d.id}-3-wearables.png`));
}

/* ── sheet 4: four times of day in the real home room, and both themes ──── */

function loadPng(rel: string): { w: number; h: number; data: Uint8Array } {
  const p = PNG.sync.read(readFileSync(resolve(WEB, rel)));
  return { w: p.width, h: p.height, data: p.data };
}
const ROOM_BG = {
  day: loadPng("art/rooms/65_forest-hut/backgrounds/room65a.png"),
  evening: loadPng("art/rooms/65_forest-hut/backgrounds/room65b.png"),
  night: loadPng("art/rooms/65_forest-hut/backgrounds/room65c.png"),
};

/**
 * The room as lighting.ts draws it: the phase's background, the warm light pool (added, beneath the floor, so behind
 * the pet), the pet, the lights-out veil while it sleeps (#120d26 at 0.42, over the pet), and the vignette on top.
 */
function room(phase: "day" | "evening" | "night", pets: Uint8ClampedArray[], asleep: boolean): Img {
  const img = new Img(128, 128);
  img.blit(ROOM_BG[phase].data, 128, 128, 0, 0);
  const lightAlpha = phase === "night" ? 0.22 : phase === "evening" ? 0.18 : 0;
  const [gr, gg, gb] = hexToRgba(phase === "night" ? "#FFB85C" : "#FFA45A");
  const spots = pets.length === 1 ? [64] : [36, 92];
  for (const x0 of spots)
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 128; x++) {
        const r = Math.hypot(x + 0.5 - x0, y + 0.5 - 90) / 40;
        if (r >= 1) continue;
        const k = (r < 0.45 ? 1 - (r / 0.45) * 0.55 : 0.45 * (1 - (r - 0.45) / 0.55)) * lightAlpha;
        const i = (y * 128 + x) * 4;
        img.data[i] = Math.min(255, (img.data[i] ?? 0) + gr * k);
        img.data[i + 1] = Math.min(255, (img.data[i + 1] ?? 0) + gg * k);
        img.data[i + 2] = Math.min(255, (img.data[i + 2] ?? 0) + gb * k);
      }
  pets.forEach((p, k) => img.blit(p, SIZE, SIZE, (spots[k] ?? 64) - 24, 104 - 45));
  if (asleep) img.fill(0, 0, 128, 128, "#120D26", 0.42);
  const vig = phase === "night" ? 0.42 : phase === "evening" ? 0.3 : 0.16;
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++) {
      const r = Math.hypot(x + 0.5 - 64, y + 0.5 - 70.4) / 128;
      const t = Math.min(1, Math.max(0, (r - 0.3) / 0.48));
      if (t > 0) img.blend(x, y, 0x1b, 0x16, 0x30, t * vig);
    }
  return img;
}

const NAME_COLOURS = [
  ["CORAL", "#B83A24", "#FF9A82"],
  ["HONEY", "#7D5A00", "#FFD45E"],
  ["LEAF", "#2A7040", "#8FE0A5"],
  ["SKY", "#1F5FAA", "#8CC4FF"],
  ["VIOLET", "#6A3BBD", "#C9A8FF"],
  ["ROSE", "#A82C62", "#FF9DC4"],
  ["LAGOON", "#0C6A66", "#6FE0D6"],
  ["EMBER", "#9A4210", "#FFB36B"],
] as const;

function sheetLight(d: Direction): void {
  const RS = 3;
  const rw = 128 * RS + 12;
  const img = new Img(rw * 4 + 140, 60 + 3 * (128 * RS + 30) + 2 * 330 + 20);
  img.text(`${d.id}  ${d.name}: TIMES OF DAY IN THE HOME ROOM (ORDINARY LEFT, FOUNDER RIGHT)  X3`, 8, 8, "#2B2140");
  const phases: [string, "day" | "evening" | "night", boolean, Expression][] = [
    ["MORNING / DAY", "day", false, "happy"],
    ["EVENING", "evening", false, "neutral"],
    ["NIGHT", "night", false, "sleepy"],
    ["NIGHT LIGHTS OUT", "night", true, "asleep"],
  ];
  LINES.forEach((line, li) => {
    const y = 40 + li * (128 * RS + 30);
    img.text(line, 8, y + 180, "#2B2140");
    phases.forEach(([label, ph, asleep, e], k) => {
      const r = room(
        ph,
        [pet(line, "adult", ORDINARY[line], e, !asleep), pet(line, "adult", d.of[line], e, !asleep)],
        asleep,
      );
      const x = 130 + k * rw;
      if (li === 0) img.text(label, x, y - 4, "#5B4E73");
      img.blit(r.data, 128, 128, x, y + 12, RS);
    });
  });
  // the themes: the founder adults on the cream page and the dark page, each over its name in all eight colours
  const ty = 40 + 3 * (128 * RS + 30);
  for (const [ti, bg, idx] of [
    [0, CREAM, 1],
    [1, DARK_PAGE, 2],
  ] as const) {
    const y = ty + ti * 330;
    img.fill(0, y, img.w, 320, bg);
    img.fill(rw * 2 + 140, y + 8, rw * 2 - 20, 300, ti === 0 ? "#FFFDF8" : DARK_CARD);
    img.text(
      ti === 0 ? "LIGHT THEME: CREAM PAGE AND CARD" : "DARK THEME: NIGHT PAGE AND CARD",
      8,
      y + 8,
      ti === 0 ? "#2B2140" : "#FFF3E2",
    );
    NAME_COLOURS.forEach((nc, k) => {
      const line = LINES[k % 3] ?? "gentle";
      const onCard = k >= 4;
      const x = (onCard ? rw * 2 + 160 : 20) + (k % 4) * 190;
      img.blit(
        pet(
          line,
          "adult",
          d.of[line],
          (["happy", "neutral", "sparkly", "love"] as const)[k % 4] ?? "happy",
          k % 2 === 0,
        ),
        SIZE,
        SIZE,
        x,
        y + 40,
        3,
      );
      img.text(nc[0], x + 10, y + 40 + 150, nc[idx], 4);
    });
  }
  written.push(img.save(`${d.id}-4-times-themes.png`));
}

/* ── sheet 5: the lineup that proves it stands apart ─────────────────────── */

function lineupRow(img: Img, d: Direction, y: number, S: number): void {
  const items: { c: PixelCanvas; pal: Palette; w?: number; h?: number }[] = [];
  for (const line of LINES)
    items.push({ c: drawPet(line, "adult", { expression: "happy", lit: true }), pal: d.of[line] });
  for (const line of LINES)
    items.push({ c: drawPet(line, "adult", { expression: "happy", lit: true }), pal: ORDINARY[line] });
  items.push({ c: drawEgg("coral"), pal: { ...SHELL, ...GILDED, x: CORAL.m, X: CORAL.d } });
  for (const [line, pal] of [
    ["gentle", MINT],
    ["curious", LILAC],
    ["bold", PEACH],
    ["gentle", NIGHT],
    ["bold", SILICON],
    ["gentle", MARS],
  ] as const)
    items.push({ c: drawPet(line, "adult", { expression: "happy", lit: true }), pal });
  items.push({ c: drawCat("sit0"), pal: CAT, w: CAT_W, h: CAT_H });
  items.push({ c: drawFly(), pal: FLY });
  let x = 120;
  for (const it of items) {
    img.blit(sprite(it.c, it.pal), it.c.w, it.c.h, x, y + (SIZE - it.c.h) * S, S);
    x += it.c.w * S + 6 * S;
  }
}

function sheetLineup(d: Direction): void {
  const img = new Img(
    120 + 15 * (SIZE + 6) * 3 + 20,
    40 + (SIZE * 3 + 30) + (SIZE * 2 + 30) + (SIZE + 30) + 2 * (SIZE * 2 + 30) + 40,
  );
  img.text(
    `${d.id}  ${d.name}: FOUNDERS / ORDINARY / GILDED / MINT LILAC PEACH NIGHT / SILICON MARS / CAT / FLY`,
    8,
    8,
    "#2B2140",
  );
  let y = 40;
  for (const S of [3, 2, 1]) {
    img.text(`X${S}`, 8, y + (SIZE * S) / 2, "#2B2140");
    lineupRow(img, d, y, S);
    y += SIZE * S + 30;
  }
  img.fill(0, y - 10, img.w, img.h - y + 10, DARK_PAGE);
  for (const S of [2, 1]) {
    img.text(`X${S}`, 8, y + (SIZE * S) / 2, "#FFF3E2");
    lineupRow(img, d, y, S);
    y += SIZE * S + 30;
  }
  written.push(img.save(`${d.id}-5-lineup.png`));
}

/* ── sheet 6: the dawn shell egg ─────────────────────────────────────────── */

function sheetEggs(d: Direction): void {
  const S = 4;
  const cell = SIZE * S + 10;
  const img = new Img(140 + cell * 5, 50 + cell * 2 + 20);
  img.text(`${d.id}  ${d.name}: EGGS  NORMAL (3 LINES) / GILDED / FOUNDER DAWN SHELL  X4`, 8, 8, "#2B2140");
  const eggs: Palette[] = [
    { ...SHELL, x: CORAL.m, X: CORAL.d },
    { ...SHELL, x: SUNNY.m, X: SUNNY.d },
    { ...SHELL, x: SKY.m, X: SKY.d },
    { ...SHELL, ...GILDED, x: CORAL.m, X: CORAL.d },
    d.shell,
  ];
  for (const [row, bg] of [
    [0, CREAM],
    [1, DARK_PAGE],
  ] as const) {
    img.fill(0, 40 + row * cell, img.w, cell, bg);
    eggs.forEach((pal, k) =>
      img.blit(sprite(drawEgg("coral", row === 0 ? 0 : 1, row), pal), SIZE, SIZE, 140 + k * cell, 40 + row * cell, S),
    );
  }
  img.text("cream", 8, 40 + cell / 2, "#2B2140");
  img.text("dark", 8, 40 + cell + cell / 2, "#FFF3E2");
  written.push(img.save(`${d.id}-6-eggs.png`));
}

/* ── the side-by-side: every direction on one sheet ──────────────────────── */

function sheetCompare(): void {
  const S = 3;
  const cell = SIZE * S + 6;
  const groups = [ORDINARY, ...DIRECTIONS.map((d) => d.of)];
  const names = ["ORDINARY", ...DIRECTIONS.map((d) => `${d.id} ${d.name}`)];
  const shells = [{ ...SHELL, x: CORAL.m, X: CORAL.d }, ...DIRECTIONS.map((d) => d.shell)];
  const img = new Img(330 + cell * 7, 40 + groups.length * (cell + 24) + 2 * (SIZE * 2 + 40));
  img.text(
    "FOUNDER DAWN COLOURS: THE DIRECTIONS SIDE BY SIDE  X3  (ADULT HAPPY LIT / TEEN NEUTRAL / CHILD SPARKLY / EGG)",
    8,
    8,
    "#2B2140",
  );
  groups.forEach((g, r) => {
    const y = 36 + r * (cell + 24);
    img.text(names[r] ?? "", 8, y + 70, "#2B2140");
    LINES.forEach((line, k) => img.blit(pet(line, "adult", g[line], "happy", true), SIZE, SIZE, 330 + k * cell, y, S));
    img.blit(pet("gentle", "teen", g.gentle, "neutral"), SIZE, SIZE, 330 + 3 * cell, y, S);
    img.blit(pet("bold", "child", g.bold, "sparkly", true), SIZE, SIZE, 330 + 4 * cell, y, S);
    img.blit(pet("curious", "baby", g.curious, "sleepy"), SIZE, SIZE, 330 + 5 * cell, y, S);
    img.blit(sprite(drawEgg("coral"), shells[r] ?? SHELL), SIZE, SIZE, 330 + 6 * cell, y, S);
  });
  // the same at true size on both themes, where the decision is actually made
  let y = 36 + groups.length * (cell + 24);
  for (const bg of [CREAM, DARK_PAGE]) {
    img.fill(0, y, img.w, SIZE * 2 + 40, bg);
    groups.forEach((g, r) =>
      LINES.forEach((line, k) => {
        img.blit(pet(line, "adult", g[line], "happy", true), SIZE, SIZE, 20 + r * 3 * 60 * 1 + k * 52, y + 10, 1);
        img.blit(pet(line, "adult", g[line], "neutral", false), SIZE, SIZE, 20 + r * 180 + k * 52 + 0, y + 64, 1);
      }),
    );
    y += SIZE * 2 + 40;
  }
  written.push(img.save(`0-compare-directions.png`));
}

/* ── the numbers ─────────────────────────────────────────────────────────── */

const OTHERS: Record<string, Palette> = {
  CORAL,
  SUNNY,
  SKY,
  SHELL,
  GILDED,
  MINT,
  LILAC,
  PEACH,
  NIGHT,
  SILICON,
  MARS,
  CAT,
  FLY,
};

/** Mean CIEDE2000 over the pixels of the drawn adult (neutral, unlit) between two palettes: what the eye compares. */
function spriteDistance(line: Line, a: Palette, b: Palette): number {
  const c = drawPet(line, "adult", { expression: "neutral" });
  let sum = 0;
  let n = 0;
  for (const r of c.px) {
    if (r === "." || r === "s") continue;
    sum += deltaE00(a[r], b[r]);
    n++;
  }
  return sum / n;
}

const round = (v: number, k = 2) => Math.round(v * 10 ** k) / 10 ** k;

function metrics(d: Direction) {
  const lines = Object.fromEntries(
    LINES.map((line) => {
      const p = d.of[line];
      const contrast = {
        eyeOnMain: round(wcagContrast(p.e, p.m)),
        eyeOnLight: round(wcagContrast(p.e, p.l)),
        shineOnEye: round(wcagContrast(p.w, p.e)),
        litTraceOnMain: round(wcagContrast(p.t, p.m)),
        unlitTraceOnMain: round(wcagContrast(p.d, p.m)),
        nodeOnMain: round(wcagContrast(p.n, p.m)),
        outlineOnCream: round(wcagContrast(p.O, CREAM)),
        outlineLitOnDark: round(wcagContrast(p.o, DARK_PAGE)),
      };
      const mainDistance = Object.fromEntries(
        Object.entries(OTHERS).map(([k, o]) => [k, round(deltaE00(p.m, o.m), 1)]),
      );
      const nearest = Object.entries(mainDistance).sort((x, y) => x[1] - y[1])[0] ?? ["none", 0];
      const sprite = {
        vsOrdinary: round(spriteDistance(line, p, ORDINARY[line]), 1),
        vsNearestPalette: Object.entries(OTHERS)
          .map(([k, o]) => [k, round(spriteDistance(line, p, o), 1)] as const)
          .sort((x, y) => x[1] - y[1])[0],
      };
      const ownLineMain = round(deltaE00(p.m, ORDINARY[line].m), 1);
      const otherLines = LINES.filter((l) => l !== line).map((l) => round(deltaE00(p.m, ORDINARY[l].m), 1));
      return [
        line,
        {
          contrast,
          mainDistance,
          nearestMain: nearest,
          sprite,
          readsAsLine: { ownLineMain, otherLinesMain: otherLines },
        },
      ];
    }),
  );
  const between = {
    gentle_bold: round(deltaE00(d.of.gentle.m, d.of.bold.m), 1),
    gentle_curious: round(deltaE00(d.of.gentle.m, d.of.curious.m), 1),
    bold_curious: round(deltaE00(d.of.bold.m, d.of.curious.m), 1),
  };
  const shell = {
    vsShellMain: round(deltaE00(d.shell.m, SHELL.m), 1),
    vsGildedMain: round(deltaE00(d.shell.m, GILDED.m), 1),
    vsCatMain: round(deltaE00(d.shell.m, CAT.m), 1),
    outlineOnCream: round(wcagContrast(d.shell.O, CREAM)),
  };
  return { id: d.id, name: d.name, lines, between, shell };
}

for (const d of DIRECTIONS) {
  sheetStages(d);
  sheetForms(d);
  sheetWear(d);
  sheetLight(d);
  sheetLineup(d);
  sheetEggs(d);
}
sheetCompare();
const m = [{ id: "0", name: "ORDINARY (BASELINE)", of: ORDINARY, shell: SHELL }, ...DIRECTIONS].map(metrics);
writeFileSync(resolve(OUT, "metrics.json"), JSON.stringify(m, null, 2));
for (const d of m) {
  console.log(`\n${d.id} ${d.name}  between lines ${JSON.stringify(d.between)}  shell ${JSON.stringify(d.shell)}`);
  for (const [line, v] of Object.entries(d.lines))
    console.log(
      `  ${line.padEnd(8)} contrast ${JSON.stringify(v.contrast)}\n           nearest main ${v.nearestMain[0]} ${v.nearestMain[1]}  sprite vs ordinary ${v.sprite.vsOrdinary}  nearest sprite ${(v.sprite.vsNearestPalette ?? []).join(" ")}  own-line main ${v.readsAsLine.ownLineMain} other lines ${v.readsAsLine.otherLinesMain.join(",")}`,
    );
}
console.log(`\n${written.length} sheets in ${OUT}`);
