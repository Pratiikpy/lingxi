/**
 * Row T, the circuit toy (BUILD-STATUS 398): the switches a person flips become the pet's senses, the situation is
 * packed for X Layer exactly as PetRegistry._packBits packs it, and the mark beside the answer says honestly what X
 * Layer said, or did not.
 */
import { describe, expect, it } from "vitest";
import { INPUT_FIELDS, decodeSenses, encodeSenses, timeOfDay } from "@lingxi/brain";
import { SWITCHES, chainMark, faceFor, packBits, toggled, toySenses, unpackBits } from "./toy";

describe("the toy's switches become the pet's senses", () => {
  it("with nothing on, the pet is full, happy, fine, tidy, alone and nothing is happening, at the hour given", () => {
    const s = toySenses(new Set(), 9);
    expect(s).toEqual({ hunger: 0, joy: 2, energy: 2, clean: 2, time: timeOfDay(9), action: 0, event: 0, owner: 0 });
  });

  it("each switch sets its own sense, and only that one", () => {
    const base = toySenses(new Set(), 14);
    const expected: Record<string, Partial<typeof base>> = {
      hungry: { hunger: 2 },
      tired: { energy: 1 },
      dirty: { clean: 0 },
      friend: { event: 1 },
      scary: { event: 3 },
      here: { owner: 1 },
    };
    for (const sw of SWITCHES) expect(toySenses(new Set([sw.id]), 14), sw.id).toEqual({ ...base, ...expected[sw.id] });
  });

  it("a friend near and something scary share one sense: turning one on turns the other off", () => {
    expect([...toggled(new Set(["friend"]), "scary")]).toEqual(["scary"]);
    expect([...toggled(new Set(["scary", "here"]), "friend")].sort()).toEqual(["friend", "here"]);
    expect([...toggled(new Set(["friend"]), "friend")]).toEqual([]);
  });

  it("every one of the 64 switch combinations gives senses the brain accepts, and they read back the same", () => {
    const ids = SWITCHES.map((s) => s.id);
    for (let m = 0; m < 1 << ids.length; m++) {
      const on = new Set(ids.filter((_, i) => m & (1 << i)));
      if (on.has("friend") && on.has("scary")) continue;
      const s = toySenses(on, 20);
      expect(decodeSenses(encodeSenses(s))).toEqual(s);
    }
  });

  it("names every switch in both languages, and covers the senses the plan promises", () => {
    for (const sw of SWITCHES) {
      expect(sw.en.length).toBeGreaterThan(0);
      expect(sw.zh.length).toBeGreaterThan(0);
    }
    const fields = new Set(INPUT_FIELDS.map((f) => f.name));
    for (const sw of SWITCHES) expect(fields.has(sw.field)).toBe(true);
    expect(SWITCHES.map((s) => s.id)).toEqual(["hungry", "tired", "dirty", "friend", "scary", "here"]);
  });
});

describe("packed for X Layer as PetRegistry._packBits packs it", () => {
  it("little-endian: bit 0 of the value is bit 0 of the first byte", () => {
    expect(packBits(0x1234, 16)).toBe("0x3412");
    expect(packBits(5, 8)).toBe("0x05");
    expect(packBits(0x1ff, 9)).toBe("0xff01");
    expect(packBits(0, 0)).toBe("0x");
    expect(packBits(0xffff, 16)).toBe("0xffff");
  });

  it("reads a state the processor returns back into the number it packed", () => {
    for (const [v, bits] of [
      [0, 8],
      [0xa5, 8],
      [0x1ff, 9],
      [0xbeef, 16],
      [0x123456, 24],
    ] as const)
      expect(unpackBits(packBits(v, bits))).toBe(v);
  });

  it("refuses a value too large for its bits rather than cut it", () => {
    expect(() => packBits(256, 8)).toThrow();
    expect(() => packBits(-1, 8)).toThrow();
  });
});

describe("the mark beside the answer", () => {
  const ok = { out: 0x12, state: 3 };
  it("asks, then agrees when X Layer's answer and next memory equal the page's", () => {
    expect(chainMark({ phase: "asking", since: 0, now: 1_000 }).kind).toBe("asking");
    expect(chainMark({ phase: "answered", local: ok, chain: ok, block: 77n, viaServer: false }).kind).toBe("agrees");
  });

  it("says when X Layer was slow, and keeps asking", () => {
    expect(chainMark({ phase: "asking", since: 0, now: 5_999 }).kind).toBe("asking");
    expect(chainMark({ phase: "asking", since: 0, now: 6_000 }).kind).toBe("slow");
  });

  it("shows a disagreement plainly: the answer, or the next memory", () => {
    expect(
      chainMark({ phase: "answered", local: ok, chain: { out: 0x13, state: 3 }, block: 1n, viaServer: false }).kind,
    ).toBe("differs");
    expect(
      chainMark({ phase: "answered", local: ok, chain: { out: 0x12, state: 2 }, block: 1n, viaServer: false }).kind,
    ).toBe("differs");
  });

  it("says when the answer came through Lingxi's server because every public node failed", () => {
    expect(chainMark({ phase: "answered", local: ok, chain: ok, block: 9n, viaServer: true }).kind).toBe(
      "agrees-via-server",
    );
  });

  it("says when nothing answered, and when the device is offline", () => {
    expect(chainMark({ phase: "down" }).kind).toBe("down");
    expect(chainMark({ phase: "offline" }).kind).toBe("offline");
  });
});

describe("the pet's face for its answer, as the room draws it (scene/petLife.ts)", () => {
  it("what it wants first: sulk, sleepy, sad when it wants food, shy when it wants a cuddle", () => {
    expect(faceFor(5, 2)).toBe("sulk");
    expect(faceFor(3, 3)).toBe("sleepy");
    expect(faceFor(1, 2)).toBe("sad");
    expect(faceFor(6, 1)).toBe("shy");
  });
  it("otherwise its mood: sparkly when excited, happy, sulk when grumpy, else neutral", () => {
    expect(faceFor(2, 3)).toBe("sparkly");
    expect(faceFor(0, 2)).toBe("happy");
    expect(faceFor(4, 0)).toBe("sulk");
    expect(faceFor(0, 1)).toBe("neutral");
  });
});
