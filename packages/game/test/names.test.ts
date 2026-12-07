import { describe, expect, it, vi } from "vitest";
import { compileProgram, netlistBytes } from "@lingxi/brain";
import { composeProgram } from "../src/lessons";
import { NAME_MAX, nameFromBrain, shownName, takeVisible, visibleLength } from "../src/names";
import { friendPartner } from "../src/partners";
import { parseCard } from "../src/family";

const bytes = (line: "gentle" | "bold" | "curious", instincts = 0) =>
  netlistBytes(compileProgram(composeProgram(line, [], instincts)));

describe("names from the brain", () => {
  it("the same circuit always gives the same name, a different circuit a different one", () => {
    expect(nameFromBrain(bytes("gentle"))).toEqual(nameFromBrain(bytes("gentle")));
    const names = new Set<string>();
    for (const line of ["gentle", "bold", "curious"] as const)
      for (let i = 0; i < 16; i++) names.add(nameFromBrain(bytes(line, i)).en);
    expect(names.size).toBeGreaterThan(30);
  });

  it("each draw gives another name, short, in both languages", () => {
    const b = bytes("curious", 4);
    const draws = Array.from({ length: 12 }, (_, k) => nameFromBrain(b, k));
    expect(new Set(draws.map((d) => d.en)).size).toBeGreaterThan(8);
    for (const d of draws) {
      expect(d.en).toMatch(/^[A-Z][a-z]{2,8}$/);
      expect([...d.zh]).toHaveLength(2);
      expect(d.from).toMatch(/^0x[0-9a-f]{8}$/);
    }
  });
});

describe("another player's pet name, as the game shows it (A16)", () => {
  it("shows a character that shows as nothing, so a name can never pass for another", () => {
    expect(shownName("Mochi\u061c", 12)).toBe("Mochi\ufffd");
    expect(shownName("Mo\u200bchi", 12)).toBe("Mo\ufffdchi");
    expect(shownName("Mochi\u{1d173}", 12)).toBe("Mochi\ufffd");
  });

  it("drops control characters and angle brackets, trims, and leaves an ordinary name as it is", () => {
    expect(shownName("  <Mo\u0007chi>  ", 12)).toBe("Mochi");
    expect(shownName("团子 🐱", 12)).toBe("团子 🐱");
    expect(shownName(42, 12)).toBe("");
  });

  it("shows visible punctuation and emoji as they are: only what draws as nothing is marked", () => {
    for (const name of ["Mo\u2026", "Pip \u2014 Tofu", "\u2018Mochi\u2019"]) expect(shownName(name, 12)).toBe(name);
    const emoji = [
      "Pip \u2764\ufe0f",
      "\u{1f468}\u200d\u{1f469}\u200d\u{1f467}",
      "1\ufe0f\u20e3",
      "\u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}",
      "\u{1f44b}\u{1f3fd}",
    ];
    for (const name of emoji) expect(shownName(name, 24), name).toBe(name);
  });

  it("marks a joiner or selector that belongs to no emoji, and a space that is not a space", () => {
    expect(shownName("Mochi\u200d", 12)).toBe("Mochi\ufffd");
    expect(shownName("Moc\ufe0fhi", 12)).toBe("Moc\ufffdhi");
    expect(shownName("Mo\u00a0chi", 12)).toBe("Mo\ufffdchi");
    expect(shownName("Mo\u3000chi", 12)).toBe("Mo\ufffdchi");
    expect(shownName("\u{1f431}\u200dMochi", 12)).toBe("\u{1f431}\ufffdMochi");
  });

  it("stays quick on a hostile name: a long run of flag tags or joiners is read only so far", () => {
    const started = performance.now();
    // P5: a flag followed by 200,000 tags is one visible character; it is held to 8 code units a character (96 here)
    const flag = shownName("\u{1f3f4}" + "\u{e0067}".repeat(200_000), 12);
    expect(flag.length).toBeLessThanOrEqual(96);
    expect(flag.startsWith("\u{1f3f4}")).toBe(true);
    expect(shownName("\u200d".repeat(200_000), 12)).toBe("\ufffd".repeat(12));
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("cuts a long name without splitting a character in two", () => {
    // P5: twelve visible characters are kept whole, the cat among them (counted in UTF-16 units it was dropped)
    expect(shownName("abcdefghijk🐱", 12)).toBe("abcdefghijk🐱");
    expect(shownName("abcdefghijkl🐱", 12)).toBe("abcdefghijkl");
    expect(shownName("abcdefghijklmnop", 12)).toBe("abcdefghijkl");
  });

  it("is how a friend's card and a family's papers carry a name", () => {
    const friend = friendPartner({ id: "abc", name: "Tofu\u061c", line: "bold", stage: "teen", lessons: "[]" });
    expect(friend?.name.en).toBe("Tofu\ufffd");
    const papers = parseCard(
      JSON.stringify({
        lessons: [],
        family: {
          generation: 1,
          parents: [
            { name: "Mochi\u180b", line: "gentle", lessons: [] },
            { name: "Pip", line: "bold", lessons: [] },
          ],
        },
      }),
    );
    expect(papers?.family?.parents.map((p) => p.name)).toEqual(["Mochi\ufffd", "Pip"]);
  });
});

// P5: a name is limited and cut by the characters a reader sees, never inside one
describe("names measured in visible characters (P5)", () => {
  it("counts an emoji with a skin tone, a family joined by ZWJ, a flag and an accent built from two code points as one each", () => {
    expect(visibleLength("👍🏽")).toBe(1);
    expect(visibleLength("👨‍👩‍👧")).toBe(1);
    expect(visibleLength("🇨🇳")).toBe(1);
    expect(visibleLength("é")).toBe(1);
    expect(visibleLength("小宝贝")).toBe(3);
  });

  it("cuts after the last whole character, never in the middle of one", () => {
    const name = "Pip👨‍👩‍👧🇨🇳Bean😀Momo";
    expect(takeVisible(name, 5)).toBe("Pip👨‍👩‍👧🇨🇳");
    expect(takeVisible("😀".repeat(13), NAME_MAX)).toBe("😀".repeat(12));
    expect(takeVisible("short", NAME_MAX)).toBe("short");
  });

  // CI-1: the segmenter is made only for a name that needs it (making one cost the egg screen ~12 ms, ~50 ms on a slow
  // phone); text read without it must count exactly as the segmenter would
  it("reads plain names without the segmenter, and counts them exactly as it would", async () => {
    const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    const truth = (text: string) => Array.from(seg.segment(text), (g) => g.segment);
    const plain = [
      [0x20, 0x7e],
      [0xa0, 0x24f],
      [0x4e00, 0x9fff],
      [0xff01, 0xff5e],
    ].flatMap(([a, b]) => Array.from({ length: b! - a! + 1 }, (_, i) => String.fromCodePoint(a! + i)));
    const { graphemes } = await import("../src/names");
    // every plain character alone, and each beside the next (no two of them ever join)
    expect(graphemes(plain.join(""))).toEqual(truth(plain.join("")));
    for (const text of ["Numibo", "Pi chi", "团团糖", "Zoë", "Ａｂｃ", "a\u0301", "e\u0301x", "한국", "👍🏽x", "x\u200d"])
      expect(graphemes(text), text).toEqual(truth(text));

    vi.resetModules();
    const Real = Intl.Segmenter;
    let made = 0;
    // the lib types the constructor read-only; the runtime lets a test put its own in its place
    const intl = Intl as { Segmenter: typeof Real };
    intl.Segmenter = class extends Real {
      constructor(...args: ConstructorParameters<typeof Real>) {
        super(...args);
        made++;
      }
    };
    try {
      const fresh = await import("../src/names");
      expect(fresh.visibleLength("Numibo") + fresh.visibleLength("团团糖")).toBe(9);
      expect(made, "a plain name makes no segmenter").toBe(0);
      expect(fresh.visibleLength("👍🏽")).toBe(1);
      expect(made, "an emoji makes one").toBe(1);
      fresh.visibleLength("👨‍👩‍👧");
      expect(made, "and only one").toBe(1);
    } finally {
      intl.Segmenter = Real;
    }
  });

  it("shows a name to its limit in visible characters", () => {
    expect(shownName("👨‍👩‍👧".repeat(13), 12)).toBe("👨‍👩‍👧".repeat(12));
    expect(shownName("Pip👍🏽👍🏽👍🏽👍🏽👍🏽👍🏽👍🏽👍🏽👍🏽👍🏽", 12)).toBe("Pip👍🏽👍🏽👍🏽👍🏽👍🏽👍🏽👍🏽👍🏽👍🏽");
  });
});
