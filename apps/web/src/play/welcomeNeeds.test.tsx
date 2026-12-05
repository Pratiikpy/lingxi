// @vitest-environment happy-dom
/** G5: the welcome-back card says how the pet's needs held up while the player was away, plainly and never as blame. */
import { describe, expect, it } from "vitest";
import { needsText } from "./Welcome";

const m = (food: number, joy = 900, energy = 900, clean = 900) => ({
  food: food * 60,
  joy: joy * 60,
  energy: energy * 60,
  clean: clean * 60,
});

describe("how the needs held up while away (G5)", () => {
  it("says the needs waited at their lowest, naming each one, in English and Chinese", () => {
    const p = { name: "Pip", meters: m(240, 240), sick: false, hibernating: false };
    expect(needsText(p, "en")).toBe("Its needs waited for you at their lowest: it is hungry and a little low now.");
    expect(needsText(p, "zh")).toBe("它的需求停在最低处等你回来：现在饿了、有点闷。");
  });

  it("tells the illness of real neglect and the long sleep, each with what to do", () => {
    expect(needsText({ name: "Pip", meters: m(100), sick: true, hibernating: false }, "en")).toBe(
      "After days without care, Pip fell ill. Medicine makes it well.",
    );
    expect(needsText({ name: "Pip", meters: m(0), sick: true, hibernating: true }, "en")).toBe(
      "Pip's food ran out and it fell into a long sleep. Feed it or give it a pat to wake it.",
    );
    expect(needsText({ name: "Pip", meters: m(800), sick: false, hibernating: false }, "zh")).toBe(
      "它的需求都还好好的。",
    );
  });

  it("once the four-day floor ran out, says the needs fell past it, which are at zero and what it needs before it falls ill (HB8-1)", () => {
    // 6.5 days alone, as the game tester found it: Full and Happy at zero, Rested 60, Clean low
    const since: [number, number, number, number] = [9360, 9360, 9360, 9360];
    const p = { name: "Pip", meters: m(0, 0, 60, 120), sick: false, hibernating: false, sinceCared: since };
    const en = needsText(p, "en");
    expect(en).not.toMatch(/waited for you at their lowest/);
    expect(en).toBe(
      "It was alone too long for its needs to wait at their lowest: it is hungry, a little low, tired and dusty now. Full and Happy are at zero. Without a meal soon, it will fall ill.",
    );
    const zh = needsText(p, "zh");
    expect(zh).not.toMatch(/停在最低处等你回来/);
    expect(zh).toBe(
      "它独自等得太久，需求没能停在最低处：现在饿了、有点闷、累了、灰扑扑的。饱腹和开心已经归零。再不喂它吃饭，它就要生病了。",
    );
    // under the floor with its hold run out but not yet at zero: no zero sentence, no warning
    const fell = { ...p, meters: m(200, 900, 900, 900) };
    expect(needsText(fell, "en")).toBe(
      "It was alone too long for its needs to wait at their lowest: it is hungry now.",
    );
    // a need at the floor while it still holds is still told as waiting
    expect(needsText({ ...p, meters: m(240), sinceCared: [100, 100, 100, 100] }, "en")).toBe(
      "Its needs waited for you at their lowest: it is hungry now.",
    );
  });
});
