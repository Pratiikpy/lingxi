/**
 * Founder dawn colours (plan 47 A3, BUILD-STATUS 402). A pet hatched from or crowned with a founder egg wears its
 * line's dawn palette for life; the founder egg itself wears the dawn shell. Same 17 roles as every palette, so the
 * same drawings recolour; it changes the drawing and nothing else.
 */

import type { Palette } from "./pixel";

const ink = { e: "#2B2140", w: "#FFFFFF", p: "#FF6F8E", s: "#2B214033" };

/** Gentle founder: rose-ruby coral. */
const GENTLE: Palette = {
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
};

/** Bold founder: amber. */
const BOLD: Palette = {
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
};

/** Curious founder: sapphire. */
const CURIOUS: Palette = {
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
};

/** The founder egg's shell: a sunrise sky from the highlight down to the deep shade, gold spots. */
export const FOUNDER_SHELL: Palette = {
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
};

export const FOUNDER_OF: Readonly<Record<"gentle" | "bold" | "curious", Palette>> = {
  gentle: GENTLE,
  bold: BOLD,
  curious: CURIOUS,
};

/** In the order the on-chain FounderLook stores them: 0 gentle, 1 bold, 2 curious, 3 the shell. */
export const FOUNDER_PALETTES: readonly Palette[] = [GENTLE, BOLD, CURIOUS, FOUNDER_SHELL];

/* ── colour measures used to choose and to hold these palettes ───────────── */

function channels(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
}

const linear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** WCAG 2 relative luminance of an opaque colour (alpha ignored). */
export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map(linear) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio between two colours, 1 to 21. */
export function wcagContrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** CIELAB (D65) of an sRGB colour. */
export function toLab(hex: string): [number, number, number] {
  const [r, g, b] = channels(hex).map(linear) as [number, number, number];
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** CIEDE2000 colour difference (Sharma, Wu and Dalal 2005); about 2.3 is just noticeable, 10+ is plainly different. */
export function deltaE00(hexA: string, hexB: string): number {
  const [L1, a1, b1] = toLab(hexA);
  const [L2, a2, b2] = toLab(hexB);
  const rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  const hp = (b: number, a: number) => (b === 0 && a === 0 ? 0 : (Math.atan2(b, a) / rad + 360) % 360);
  const h1p = hp(b1, a1p);
  const h2p = hp(b2, a2p);
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad);
  const Lpm = (L1 + L2) / 2;
  const Cpm = (C1p + C2p) / 2;
  let hpm = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) hpm += h1p + h2p < 360 ? 360 : -360;
    hpm /= 2;
  }
  const T =
    1 -
    0.17 * Math.cos((hpm - 30) * rad) +
    0.24 * Math.cos(2 * hpm * rad) +
    0.32 * Math.cos((3 * hpm + 6) * rad) -
    0.2 * Math.cos((4 * hpm - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hpm - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cpm ** 7 / (Cpm ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lpm - 50) ** 2) / Math.sqrt(20 + (Lpm - 50) ** 2);
  const Sc = 1 + 0.045 * Cpm;
  const Sh = 1 + 0.015 * Cpm * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh));
}
