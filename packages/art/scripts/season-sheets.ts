/**
 * The season passes' pieces on pets (BUILD-STATUS 403): every line, stage and adult form wearing the Blossom, Lantern,
 * Harvest and Frost sets, in the lines' own colours and in their founder dawn colours, at 4x. Also writes single pets (feet at
 * the bottom row) that the courtyard sheets stand in the paintings.
 *
 * Run: pnpm --filter @lingxi/art exec tsx scripts/season-sheets.ts
 * Writes to tapeout/research/run/season_art/.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import { FOUNDER_OF } from "../src/founder";
import { CORAL, SKY, SUNNY } from "../src/palettes";
import { FORMS, type Form, type Line, drawPet } from "../src/pets";
import { type Palette, toRgba } from "../src/pixel";
import { SEASON_DECOR, seasonPieces } from "../src/season";
import { type Outfit, paintOverlay, wearOverlay } from "../src/wear";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, "../../../../research/run/season_art");
mkdirSync(resolve(OUT, "pets"), { recursive: true });

const PIECES = seasonPieces();
const LINES: ReadonlyArray<[Line, Palette]> = [
  ["gentle", CORAL],
  ["bold", SUNNY],
  ["curious", SKY],
];
type Stage = "baby" | "child" | "teen" | "adult";
const BLOSSOM: Outfit = { head: "blossom-wreath", face: "petal-nose", held: "pinwheel" };
const LANTERN: Outfit = { head: "lantern-hat", face: "firefly-blush", held: "rabbit-lantern" };
const HARVEST: Outfit = { head: "straw-hat", face: "wheat-sprig", held: "apple-basket" };
const FROST: Outfit = { head: "earmuffs", face: "red-nose", held: "candied-haws" };
const SETS: readonly Outfit[] = [BLOSSOM, LANTERN, HARVEST, FROST];
const BG: [number, number, number] = [255, 247, 232];

/** One pet wearing an outfit, as RGBA at 1x (48 by 48). */
function petRgba(line: Line, pal: Palette, stage: Stage, form: Form | undefined, outfit: Outfit): Uint8ClampedArray {
  const c = drawPet(line, stage, { form, expression: "happy" });
  const rgba = toRgba(c, pal, 1);
  paintOverlay(rgba, c.w, wearOverlay(c, line, stage, outfit, 0, form, PIECES));
  return rgba;
}

function blit(png: PNG, rgba: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, s: number): void {
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = (rgba[i + 3] ?? 0) / 255;
      if (!a) continue;
      for (let dy = 0; dy < s; dy++)
        for (let dx = 0; dx < s; dx++) {
          const d = ((oy + y * s + dy) * png.width + ox + x * s + dx) * 4;
          for (let ch = 0; ch < 3; ch++)
            png.data[d + ch] = Math.round((rgba[i + ch] ?? 0) * a + (png.data[d + ch] ?? 0) * (1 - a));
          png.data[d + 3] = 255;
        }
    }
}

function sheet(cols: number, rows: number, cell: number, s: number): PNG {
  const png = new PNG({ width: cols * cell * s, height: rows * cell * s });
  for (let i = 0; i < png.data.length; i += 4) png.data.set([...BG, 255], i);
  return png;
}

/** Rows: each line × (four stages, then the four other adult forms); columns: none, each set, then each piece. */
function wearSheet(founder: boolean): void {
  const single = (o: Outfit) => Object.entries(o).map(([slot, id]) => ({ [slot]: id }) as Outfit);
  const outfits: Outfit[] = [{}, ...SETS, ...SETS.flatMap(single)];
  const rows: Array<[Line, Palette, Stage, Form | undefined]> = [];
  for (const [line, pal] of LINES) {
    const p = founder ? FOUNDER_OF[line] : pal;
    for (const st of ["baby", "child", "teen", "adult"] as const) rows.push([line, p, st, undefined]);
    for (const f of FORMS.filter((f) => f !== "puff")) rows.push([line, p, "adult", f]);
  }
  const S = 3;
  const png = sheet(outfits.length, rows.length, 50, S);
  rows.forEach(([line, pal, st, form], r) =>
    outfits.forEach((o, k) => blit(png, petRgba(line, pal, st, form, o), 48, 48, k * 50 * S, r * 50 * S, S)),
  );
  writeFileSync(resolve(OUT, founder ? "wear-founder.png" : "wear.png"), PNG.sync.write(png));
}

/** Each set worn on all three lines at adult and baby, own colours and dawn colours side by side (the summary sheet). */
function wearSummary(): void {
  const S = 4;
  const cols: Array<[Line, Palette, Stage]> = [];
  for (const [line, pal] of LINES)
    for (const st of ["baby", "adult"] as const) {
      cols.push([line, pal, st]);
      cols.push([line, FOUNDER_OF[line], st]);
    }
  const png = sheet(cols.length, SETS.length, 50, S);
  cols.forEach(([line, pal, st], k) =>
    SETS.forEach((o, r) => blit(png, petRgba(line, pal, st, undefined, o), 48, 48, k * 50 * S, r * 50 * S, S)),
  );
  writeFileSync(resolve(OUT, "wear-summary.png"), PNG.sync.write(png));
}

/** Single pets at 1x on a clear ground, for the courtyard sheets. */
function singles(): void {
  const list: Array<[string, Line, Palette, Stage, Form | undefined, Outfit]> = [
    ["gentle-adult-blossom", "gentle", CORAL, "adult", undefined, BLOSSOM],
    ["bold-teen-blossom", "bold", SUNNY, "teen", undefined, BLOSSOM],
    ["curious-adult-lantern", "curious", SKY, "adult", "moonpetal", LANTERN],
    ["gentle-child-lantern", "gentle", FOUNDER_OF.gentle, "child", undefined, LANTERN],
    ["bold-adult-harvest", "bold", SUNNY, "adult", undefined, HARVEST],
    ["curious-teen-harvest", "curious", SKY, "teen", undefined, HARVEST],
    ["gentle-adult-frost", "gentle", CORAL, "adult", "moonpetal", FROST],
    ["bold-child-frost", "bold", FOUNDER_OF.bold, "child", undefined, FROST],
  ];
  for (const [name, line, pal, st, form, o] of list) {
    const png = new PNG({ width: 48, height: 48 });
    png.data.fill(0);
    blit(png, petRgba(line, pal, st, form, o), 48, 48, 0, 0, 1);
    for (let i = 0; i < png.data.length; i += 4) if ((png.data[i + 3] ?? 0) > 0) png.data[i + 3] = 255;
    writeFileSync(resolve(OUT, "pets", `${name}.png`), PNG.sync.write(png));
  }
  writeFileSync(resolve(OUT, "pets", "season-decor.json"), JSON.stringify(SEASON_DECOR, null, 2));
}

wearSheet(false);
wearSheet(true);
wearSummary();
singles();
console.log(`wrote ${OUT}`);
