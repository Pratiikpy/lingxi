/**
 * Row V: Sprout on the green. What it wants comes from its own brain on the town's care: hungry when no one fed it
 * today, and a lesson the village voted in changes its answer; caring once a day updates the town's counts from the
 * server's answer, and a refusal leaves them as they were.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Rule } from "@lingxi/brain";

const server = {
  view: {
    week: 2918,
    lessons: [] as Rule[],
    today: { came: 0, fed: 0, petted: 0 },
    me: { cared: [] as string[] },
  },
  answer: { ok: true, today: { came: 1, fed: 1, petted: 0 } } as { ok: boolean; reason?: string; today?: unknown },
  cared: [] as string[],
};
vi.mock("./village", () => ({
  readVillage: async () => server.view,
  careFor: async (_week: number, what: string) => {
    server.cared.push(what);
    return server.answer;
  },
}));

beforeEach(() => {
  server.cared = [];
  server.answer = { ok: true, today: { came: 1, fed: 1, petted: 0 } };
});

describe("Sprout on the green", () => {
  it("answers from its own brain: no one fed it today, and a voted lesson changes what it does", async () => {
    const { sproutNow } = await import("./sproutScene");
    const hungry = sproutNow({ lessons: [], today: { came: 0, fed: 0, petted: 0 }, cared: [] }, 13, null);
    const fed = sproutNow({ lessons: [], today: { came: 0, fed: 9, petted: 9 }, cared: [] }, 13, null);
    expect(hungry.want).not.toBe(fed.want);
    // the village teaches it: when starving at midday, play
    const lesson: Rule = { when: { hunger: [3], time: [2] }, then: { want: 2, mood: 3 } };
    const taught = sproutNow({ lessons: [lesson], today: { came: 0, fed: 0, petted: 0 }, cared: [] }, 13, null);
    expect(taught).toMatchObject({ want: 2, mood: 3, line: { en: "Play with me!" } });
  });

  it("reads the week, then cares once and takes the town's counts from the server", async () => {
    const { useSprout } = await import("./sproutScene");
    await useSprout.getState().refresh();
    expect(useSprout.getState()).toMatchObject({ known: true, week: 2918, cared: [] });
    expect(await useSprout.getState().care("feed")).toEqual({ ok: true });
    expect(server.cared).toEqual(["feed"]);
    expect(useSprout.getState()).toMatchObject({ today: { fed: 1 }, cared: ["feed"] });
    server.answer = { ok: false, reason: "already" };
    expect(await useSprout.getState().care("feed")).toEqual({ ok: false, reason: "already" });
    expect(useSprout.getState().today).toEqual({ came: 1, fed: 1, petted: 0 });
  });

  it("is drawn as a mint baby by the tree, saying its line", async () => {
    const { sproutInScene } = await import("./sproutScene");
    const s = sproutInScene({ lessons: [], today: { came: 3, fed: 9, petted: 9 }, cared: ["visit"] }, "zh", 5);
    expect(s).toMatchObject({ id: "village", name: "小苗", line: "gentle", stage: "baby", look: { x: 100 } });
    expect(s.say.text.length).toBeGreaterThan(0);
  });
});

describe("Sprout's words while it is cared for (P34)", () => {
  it("eats when fed rather than asking for a snack, and still asks when no one feeds it", async () => {
    const { sproutNow } = await import("./sproutScene");
    const town = { lessons: [], today: { came: 3, fed: 1, petted: 1 }, cared: ["visit" as const] };
    expect(sproutNow(town, 15, "feed").line.en).toBe("Yum! Thank you.");
    expect(sproutNow(town, 15, "feed").line.zh).toBe("好吃！谢谢你。");
    expect(sproutNow({ ...town, today: { came: 3, fed: 0, petted: 1 } }, 15, null).line.en).toBe("Is there a snack?");
    expect(sproutNow(town, 15, "pet").line.en, "petted and resting, it enjoys it").toBe("Mm, that's nice.");
  });
});
