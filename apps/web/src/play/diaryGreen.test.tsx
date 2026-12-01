// @vitest-environment happy-dom
/**
 * Row V: the diary's "On the village green" lines, rendered. Apart from the pet's replayed thoughts and said apart; a
 * day with nothing done on the green shows none; in both languages.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPet, mindBrain } from "@lingxi/game";
import { useLang } from "../i18n";
import { canvasStandIn } from "./canvasStandIn";

const AT = Date.UTC(2026, 11, 12, 10);
const clock = { t: AT };
vi.mock("../game/gameClock", () => ({ now: () => clock.t }));
vi.mock("../game/apiBase", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../game/apiBase")>()),
  API_BASE: "https://api.test",
}));
const lesson = { when: { hunger: [3] }, then: { want: 2, mood: 3 } };
vi.mock("../game/village", () => ({
  readVillageHistory: async () => [{ week: 2970, winner: "p1", lessons: [lesson] }],
}));

const pet = createPet({
  name: "Momo",
  line: "gentle",
  now: AT,
  tzOffsetMin: 0,
  brain: mindBrain({ line: "gentle", lessons: [] }),
});
let root: Root;
let host: HTMLElement;

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => canvasStandIn()) as never);
  localStorage.clear();
  clock.t = AT;
  const { claimTheGame } = await import("../game/saveRuntime");
  await claimTheGame();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  useLang.setState({ lang: "en" });
});

async function draw(lang: "en" | "zh") {
  useLang.setState({ lang });
  const { DiaryPanel } = await import("./Diary");
  await act(async () => root.render(createElement(DiaryPanel, { pet })));
}

describe("the diary's green lines", () => {
  it("say nothing on a day nothing was done on the green", async () => {
    await draw("en");
    expect(host.textContent).not.toContain("On the village green");
  });

  it("say what was done, apart from the pet's thoughts, in both languages", async () => {
    const { noteVillageDay } = await import("../game/villageDays");
    noteVillageDay({ fed: true });
    noteVillageDay({ petted: true });
    noteVillageDay({ voted: { when: { hunger: [3] }, then: { want: 2, mood: 3 } } });
    await draw("en");
    expect(host.textContent).toContain("On the village green");
    expect(host.textContent).toContain("Momo and I fed Sprout on the green, and petted it too.");
    expect(host.textContent).toContain("We voted for this lesson: starving, then play.");
    act(() => root.unmount());
    root = createRoot(host);
    await draw("zh");
    expect(host.textContent).toContain("在村子绿地");
    expect(host.textContent).toContain("我们去绿地喂了小苗，还摸了摸它。");
  });

  it("on the Monday after a close, say what Sprout learned", async () => {
    // Monday 14 December 2026, 10:00 UTC: week 2970 (2026-W50) closed the evening before, Beijing time
    clock.t = Date.UTC(2026, 11, 14, 10);
    await draw("en");
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(host.textContent).toContain("This week Sprout learned: starving, then play.");
  });
});
