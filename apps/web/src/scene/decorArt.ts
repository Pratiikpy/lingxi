/**
 * How every home piece is drawn, by id: the game's own (@lingxi/world DECOR_BY_ID), a season pass's two (plan 47 A4,
 * drawn in @lingxi/art SEASON_DECOR) and a keepsake's frame for each day (A5, KEEPSAKE_FRAMES, its window filled with
 * the portrait the chain drew). One lookup for the room's scene, the decorate bar and the season sheet, so a piece
 * looks the same wherever it appears.
 */
import { KEEPSAKE_FRAMES, type KeepsakeFrame, SEASON_DECOR } from "@lingxi/art";
import { DECOR_BY_ID } from "@lingxi/world";

export interface DecorArt {
  id: string;
  name: { en: string; zh: string };
  rows: readonly string[];
  colors: Record<string, string>;
  flat?: boolean;
  /** held on X Layer (the chain mark on the shelf) */
  chain: boolean;
  /** a keepsake's frame: the window its portrait fills */
  frame?: KeepsakeFrame;
}

const SEASON = new Map(SEASON_DECOR.map((d) => [d.id, d]));
const FRAMES = new Map(KEEPSAKE_FRAMES.map((f) => [f.id, f]));

export function decorArt(id: string): DecorArt | null {
  const own = DECOR_BY_ID[id];
  if (own)
    return {
      id,
      name: own.name,
      rows: own.rows,
      colors: own.colors,
      chain: !!own.chain,
      ...(own.flat ? { flat: true } : {}),
    };
  const season = SEASON.get(id);
  if (season) return { id, name: season.name, rows: season.rows, colors: season.colors, chain: true };
  const frame = FRAMES.get(id);
  // the window shows the cream mount until the portrait is in
  if (frame) return { id, name: frame.name, rows: frame.rows, colors: frame.colors, chain: true, frame };
  return null;
}

/**
 * A frame with its portrait, drawn at `scale` times the frame's pixels: the frame's own pixels, then the chain's
 * picture in the window, as the chain framed it.
 */
export function framedPortrait(frame: KeepsakeFrame, image: HTMLImageElement | null, scale: number): HTMLCanvasElement {
  const w = Math.max(...frame.rows.map((r) => r.length));
  const el = document.createElement("canvas");
  el.width = w * scale;
  el.height = frame.rows.length * scale;
  const ctx = el.getContext("2d");
  if (!ctx) return el;
  ctx.imageSmoothingEnabled = false;
  frame.rows.forEach((r, y) => {
    for (let x = 0; x < r.length; x++) {
      const c = frame.colors[r.charAt(x)];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  });
  if (image?.complete) {
    // PetLook's picture is already framed square around the pet (its viewBox), on the page's cream
    const win = frame.window;
    ctx.drawImage(image, win.x * scale, win.y * scale, win.w * scale, win.h * scale);
  }
  return el;
}
