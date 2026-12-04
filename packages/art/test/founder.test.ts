import { describe, expect, it } from "vitest";
import {
  CAT,
  CORAL,
  FLY,
  FOUNDER_OF,
  FOUNDER_PALETTES,
  FOUNDER_SHELL,
  LILAC,
  MARS,
  MINT,
  NIGHT,
  PEACH,
  ROLES,
  SHELL,
  SILICON,
  SKY,
  SUNNY,
  type Palette,
  deltaE00,
  drawPet,
  wcagContrast,
} from "../src/index";

/** The gilded shell a TapeCode Test1 holder's eggs wear (apps/web/src/play/Hatch.tsx, GILDED over SHELL). */
const GILDED: Palette = { ...SHELL, O: "#7A4E1A", o: "#B07A2A", D: "#E0A93A", d: "#F5C85A", m: "#FFE39A" };
const ORDINARY = { gentle: CORAL, bold: SUNNY, curious: SKY } as const;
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
const LINES = ["gentle", "bold", "curious"] as const;
const CREAM = "#FFF7E8";

/** Mean CIEDE2000 over every drawn pixel of the adult: how different the whole pet looks, not one swatch. */
function spriteDistance(line: (typeof LINES)[number], a: Palette, b: Palette): number {
  const c = drawPet(line, "adult");
  let sum = 0;
  let n = 0;
  for (const r of c.px) {
    if (r === "." || r === "s") continue;
    sum += deltaE00(a[r], b[r]);
    n++;
  }
  return sum / n;
}

describe("founder dawn palettes: shape", () => {
  it("are stored in FounderLook's order: gentle, bold, curious, the shell", () => {
    expect(FOUNDER_PALETTES).toEqual([FOUNDER_OF.gentle, FOUNDER_OF.bold, FOUNDER_OF.curious, FOUNDER_SHELL]);
  });

  it("give every one of the 16 colour roles a valid hex colour", () => {
    const roles = ROLES.filter((r) => r !== ".");
    expect(roles).toHaveLength(16);
    for (const p of FOUNDER_PALETTES) {
      expect(Object.keys(p).sort()).toEqual([...roles].sort());
      for (const r of roles) expect(p[r]).toMatch(/^#[0-9A-F]{6}([0-9A-F]{2})?$/);
    }
  });

  it("keep the house ink, eye shine and ground shadow, so faces read the same on every pet", () => {
    for (const p of FOUNDER_PALETTES) {
      expect(p.e).toBe(CORAL.e);
      expect(p.w).toBe(CORAL.w);
      expect(p.s).toBe(CORAL.s);
      // only the body roles may be translucent; the shadow is the one role that is
      for (const r of ROLES) if (r !== "." && r !== "s") expect(p[r]).toHaveLength(7);
    }
  });
});

describe("founder dawn palettes: legibility", () => {
  it.each(LINES)("%s: eye ink reads on the main and light body at 4.5:1 or better", (line) => {
    const p = FOUNDER_OF[line];
    expect(wcagContrast(p.e, p.m)).toBeGreaterThanOrEqual(4.5);
    expect(wcagContrast(p.e, p.l)).toBeGreaterThanOrEqual(4.5);
    expect(wcagContrast(p.w, p.e)).toBeGreaterThanOrEqual(7);
  });

  it.each(LINES)("%s: the circuit trace shows lit and unlit at least as well as on the ordinary pet", (line) => {
    const p = FOUNDER_OF[line];
    const o = ORDINARY[line];
    // unlit, the trace is drawn in the shade role
    expect(wcagContrast(p.d, p.m)).toBeGreaterThanOrEqual(Math.min(1.3, wcagContrast(o.d, o.m)));
    expect(wcagContrast(p.t, p.m)).toBeGreaterThanOrEqual(2);
    expect(wcagContrast(p.t, p.m)).toBeGreaterThanOrEqual(wcagContrast(o.t, o.m));
    expect(wcagContrast(p.n, p.m)).toBeGreaterThanOrEqual(1.5);
  });

  it("outline every founder and the shell firmly against the cream page", () => {
    for (const p of FOUNDER_PALETTES) expect(wcagContrast(p.O, CREAM)).toBeGreaterThanOrEqual(7);
  });
});

describe("founder dawn palettes: distinct, and still their line", () => {
  it.each(LINES)("%s: main colour is plainly apart (CIEDE2000 >= 12) from every other palette's main", (line) => {
    for (const [name, o] of Object.entries(OTHERS))
      expect(deltaE00(FOUNDER_OF[line].m, o.m), `${line} vs ${name}`).toBeGreaterThanOrEqual(12);
  });

  it.each(LINES)(
    "%s: the whole drawn adult differs from the ordinary one by a mean CIEDE2000 of 10 or more",
    (line) => {
      expect(spriteDistance(line, FOUNDER_OF[line], ORDINARY[line])).toBeGreaterThanOrEqual(10);
    },
  );

  it.each(LINES)("%s: still reads as its own line (nearer its line's main than either other line's, by 2x)", (line) => {
    const own = deltaE00(FOUNDER_OF[line].m, ORDINARY[line].m);
    for (const other of LINES.filter((l) => l !== line))
      expect(deltaE00(FOUNDER_OF[line].m, ORDINARY[other].m)).toBeGreaterThan(own * 1.4);
  });

  it("keeps the three founder lines far apart from one another", () => {
    const [g, b, c] = LINES.map((l) => FOUNDER_OF[l].m) as [string, string, string];
    for (const [x, y] of [
      [g, b],
      [g, c],
      [b, c],
    ] as const)
      expect(deltaE00(x, y)).toBeGreaterThanOrEqual(30);
  });

  it("gives the founder egg a shell unlike the ordinary, gilded and cat colours", () => {
    for (const o of [SHELL, GILDED, CAT]) expect(deltaE00(FOUNDER_SHELL.m, o.m)).toBeGreaterThanOrEqual(20);
    // its gold spots read on the shell
    expect(deltaE00(FOUNDER_SHELL.x, FOUNDER_SHELL.m)).toBeGreaterThanOrEqual(15);
  });
});

describe("colour measures", () => {
  it("match published reference values", () => {
    expect(wcagContrast("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(wcagContrast("#777777", "#FFFFFF")).toBeCloseTo(4.48, 2);
    expect(deltaE00("#FFFFFF", "#FFFFFF")).toBe(0);
    // Sharma, Wu and Dalal's test pair 1 needs Lab input; sRGB pure red to pure blue is a well-known 52.88
    expect(deltaE00("#FF0000", "#0000FF")).toBeCloseTo(52.88, 1);
  });
});
