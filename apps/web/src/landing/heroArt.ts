/**
 * The hero's landscape, shared by the living scene (HeroScene.tsx, PIXI) and its still (HeroStill.tsx, a plain canvas):
 * one 128-pixel room per time of day, tiled across the band at a whole-number scale, every other copy mirrored.
 */
import { type PixelCanvas, boundingBox } from "@lingxi/art";
import type { HeroPhase } from "./heroPhase";

export const ROOM = 128;
/** The ground line in the room's own pixels, where the pet and the cat stand. */
export const GROUND = 121;
/**
 * R28: the widest band drawn as a phone's (landing.css's 860 px layout): it ends in a stage of its own where the pet
 * stands clear of every word and button, and the pet there is the smaller child, whose hop the stage is measured for.
 */
export const NARROW_BAND = 860;
export const isNarrowBand = (width: number): boolean => width <= NARROW_BAND;

/** Where across the band the pet starts, as a share of its width (moved along to clear ground: clearSpans). */
export const PET_AT = 0.68;

/**
 * What the band's figures keep clear of: every word and button drawn over the band, each by what it draws (the buttons
 * one by one, not their row, which spans the whole column: measured so, a 1024 px band had no clear ground at all).
 */
export const OVER_BAND = ".l-nav > *, .l-copy > :not(.l-actions), .l-actions > *, .l-phase";
/** The gap a figure keeps from anything over the band, in room pixels. */
export const CLEAR_GAP = 4;

/** A word or button drawn over the band, in the band's own CSS pixels from its top left. */
export interface Over {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
/** A figure on the band: its top and its feet in CSS pixels from the band's top, and half its width in room pixels. */
export interface Figure {
  top: number;
  feet: number;
  half: number;
}
export type Span = readonly [number, number];

/**
 * Where across the band a figure may stand without being drawn behind a word or a button, in room pixels (Prateek,
 * 2026-11-29: on a 1024 by 768 laptop the pet stood behind "See how it thinks", on a wide and short screen behind the
 * time-of-day switch). Each thing over the band that overlaps the figure's height takes its width, widened by half the
 * figure and a gap, out of the band; the figure also stays whole on screen. The clear stretches, left to right.
 */
export function clearSpans(span: number, scale: number, figure: Figure, over: readonly Over[]): Span[] {
  const pad = figure.half + CLEAR_GAP;
  const edge = figure.half;
  const blocked = over
    .filter((o) => o.bottom > figure.top && o.top < figure.feet && o.right > o.left)
    .map((o): Span => [o.left / scale - pad, o.right / scale + pad])
    .sort((a, b) => a[0] - b[0]);
  const free: Span[] = [];
  const end = span - edge;
  let from = edge;
  for (const [lo, hi] of blocked) {
    if (lo > from) free.push([from, Math.min(lo, end)]);
    from = Math.max(from, hi);
    if (from >= end) break;
  }
  if (from < end) free.push([from, end]);
  return free.filter(([a, b]) => b > a);
}

/** What is drawn over the band `el` now (OVER_BAND), in the band's own CSS pixels; a title by its letters, not its block. */
export function overBand(el: HTMLElement): Over[] {
  const band = el.getBoundingClientRect();
  return Array.from(el.parentElement?.querySelectorAll<HTMLElement>(OVER_BAND) ?? []).map((o) => {
    let r = o.getBoundingClientRect();
    if (o.matches("h1")) {
      const letters = document.createRange();
      letters.selectNodeContents(o);
      r = letters.getBoundingClientRect();
    }
    return { left: r.left - band.left, right: r.right - band.left, top: r.top - band.top, bottom: r.bottom - band.top };
  });
}

/**
 * A figure drawn on `art` (anchored at its bottom centre, as the scene's sprites are) standing `up` room pixels above
 * the bottom of a band `height` CSS pixels tall: measured by its drawn pixels, not its canvas's empty margin (the adult
 * pet's canvas is 48 pixels square, the pet in it 31 by 32). A tap's hop, half a second, is not counted.
 */
export function figureOn(height: number, scale: number, up: number, art: PixelCanvas): Figure {
  const box = boundingBox(art);
  const mid = art.w / 2;
  const feet = height - up * scale;
  return { top: feet - (art.h - box.y) * scale, feet, half: Math.max(mid - box.x, box.x + box.w - mid) };
}

/** The clear point nearest to `x`: `x` itself when it is clear, and `x` when nothing is. */
export function nearestClear(x: number, spans: readonly Span[]): number {
  let best = x;
  let gap = Infinity;
  for (const [a, b] of spans) {
    const p = Math.min(b, Math.max(a, x));
    if (Math.abs(p - x) < gap) [gap, best] = [Math.abs(p - x), p];
  }
  return best;
}

/** The clear stretch that holds `x`, if one does. */
export const spanOf = (x: number, spans: readonly Span[]): Span | undefined =>
  spans.find(([a, b]) => x >= a - 0.5 && x <= b + 0.5);

export const BG: Record<HeroPhase, string> = {
  day: "art/rooms/49_clearing/backgrounds/playtest-a.png",
  evening: "art/rooms/49_clearing/backgrounds/playtest-b.png",
  night: "art/rooms/49_clearing/backgrounds/playtest-c.png",
};

/** The whole-number scale that makes one room cover the band's height (never below 2). */
export const heroScale = (height: number): number => Math.max(2, Math.ceil(height / ROOM));

/** The names software WebGL renderers report: Chrome's SwiftShader, Mesa's llvmpipe and softpipe, Windows' Basic Render. */
export const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software|basic render/i;

/**
 * Whether this device draws WebGL on its graphics chip. Where WebGL is software only (no GPU, a blocked driver, a
 * headless server), the animated scene turns every frame into a long task on the main thread, so the hero shows its
 * still instead (P3). Software is recognised two ways: the browser refuses a context that would carry a major
 * performance caveat, or the renderer it names is a known software one (Chrome's SwiftShader grants the context).
 */
export function hardwareWebGl(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: true }) ??
      canvas.getContext("webgl", { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return !SOFTWARE_RENDERER.test(renderer);
  } catch {
    return false;
  }
}
