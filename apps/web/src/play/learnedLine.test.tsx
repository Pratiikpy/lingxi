// @vitest-environment happy-dom
/**
 * T16: a lesson's line under it in the Mind sheet ("Last at 09:12: show it again") is there before the lesson first
 * decides, holding the same place, so the pet's own beat deciding with the lesson while the sheet is open changes the
 * line's words and moves nothing. Without it the line arrived 3 s after "Teach this" and pushed Pet School 52 px down
 * (the transitions suite, T04, layout shift 0.17).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { INPUT_FIELDS } from "@lingxi/brain";
import { type Frame, PET_SCHOOL } from "@lingxi/game";
import { leave, visit } from "../game/testGame";

// the day's replay, decided by the test: the lesson not yet used, or used once at nine
const today = vi.hoisted(() => ({ last: null as Frame | null }));
vi.mock("../game/lessonScore", () => ({
  firesToday: (pet: { lessons: unknown[] }) =>
    pet.lessons.map(() => (today.last ? { count: 1, last: today.last } : { count: 0, last: null })),
}));

afterEach(() => {
  today.last = null;
  leave();
});

const AT = Date.UTC(2026, 10, 21, 9);

async function mindSheet(lang: "en" | "zh") {
  await visit({ at: AT });
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const { useGame } = await import("../game/store");
  const { useLang } = await import("../i18n");
  const { Learned } = await import("./teach/Learned");
  useLang.setState({ lang });
  useGame.getState().hatch("gentle", "Kiri");
  // Pet School's first lesson: a friend's visit sets it off, so it has no moment to preview before it is used
  expect(useGame.getState().learn(PET_SCHOOL.find((l) => l.id === "share")!.rule).ok).toBe(true);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  // a fresh pet each time, as each beat gives the sheet one
  const draw = () => act(async () => root.render(createElement(Learned, { pet: { ...useGame.getState().pet! } })));
  await draw();
  const close = () => {
    act(() => root.unmount());
    host.remove();
  };
  return { host, draw, close };
}

const decided = (): Frame => ({
  index: 0,
  at: AT,
  senses: Object.fromEntries(INPUT_FIELDS.map((f) => [f.name, 0])) as unknown as Frame["senses"],
  want: 0,
  mood: 0,
  nudge: 0,
  rule: 0,
  program: { rules: [] } as unknown as Frame["program"],
  memory: [],
});

describe("a lesson's last-time line keeps its place (T16)", () => {
  it("holds the line before the lesson first decides, in English and Chinese", async () => {
    for (const lang of ["en", "zh"] as const) {
      const { host, close } = await mindSheet(lang);
      const slots = host.querySelectorAll(".learned li .last-time");
      expect(slots).toHaveLength(1);
      expect(slots[0]!.textContent).toBe(
        lang === "en" ? "Once it decides, its moment can be shown again here" : "它一用上，就能在这里再看那一刻",
      );
      close();
      leave();
    }
  });

  it("the lesson's first decision fills the same line, which is the only one under the lesson", async () => {
    const { host, draw, close } = await mindSheet("en");
    const before = host.querySelector(".learned li .last-time");
    expect(before).not.toBeNull();
    today.last = decided();
    await draw();
    const slots = host.querySelectorAll(".learned li .last-time");
    expect(slots).toHaveLength(1);
    expect(slots[0]!.querySelector("button")!.textContent).toMatch(/^Last at \d\d:\d\d: show it again$/);
    close();
  });

  it("the line is one tap's height whatever it holds", () => {
    const css = readFileSync(join(__dirname, "teach.css"), "utf8");
    const rule = css.match(/\.learned \.last-time \{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toMatch(/min-height:\s*44px/);
    expect(rule).toMatch(/display:\s*flex/);
  });
});
