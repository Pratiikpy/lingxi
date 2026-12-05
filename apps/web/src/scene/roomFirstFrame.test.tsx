// @vitest-environment happy-dom
/**
 * F7 (journey 32 with Rabby, 2026-12-05) and plan 47 B4's green placeholder: right after a hatch the room showed its own
 * picture while the scene's code arrived, then went flat green for up to a second: the scene's box was drawn empty while
 * Pixi started and the room's picture was decoded. The room's picture now stays over the scene until its first frame,
 * which draws the pet, is drawn, and that frame is drawn as soon as Pixi is up.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

let startPixi: () => void = () => {};
const pixiStarted = new Promise<void>((r) => (startPixi = r));
const rendered: number[] = [];

vi.mock("pixi.js/unsafe-eval", () => ({}));
vi.mock("pixi.js", () => {
  class Node {
    x = 0;
    y = 0;
    eventMode = "";
    cursor = "";
    hitArea: unknown = null;
    texture: unknown = null;
    scale = { set: () => {} };
    anchor = { set: () => {} };
    addChild() {}
    addChildAt() {}
    getChildIndex() {
      return 0;
    }
    on() {}
    toLocal() {
      return { x: 0, y: 0 };
    }
  }
  class Application {
    canvas = document.createElement("canvas");
    stage = new Node();
    screen = {};
    ticker = { add: () => {}, start() {}, stop() {} };
    async init() {
      await pixiStarted;
    }
    render() {
      rendered.push(Date.now());
    }
    resize() {}
    destroy() {}
  }
  return { Application, Container: Node, Sprite: Node };
});
const part = () => ({ update: () => {}, dispose: () => {}, sprite: {} });
vi.mock("./background", () => ({ createBackground: part }));
vi.mock("./cat", () => ({ createCat: part }));
vi.mock("./character", () => ({ createCharacter: part }));
vi.mock("./decor", () => ({ createDecor: part }));
vi.mock("./drifts", () => ({ createDrifts: part }));
vi.mock("./lighting", () => ({ createLighting: part }));
vi.mock("./particles", () => ({ createParticles: part }));
vi.mock("./petLife", () => ({ createPetLife: part }));
vi.mock("./visitors", () => ({ createVisitors: part }));
vi.mock("./roomArt", () => ({ makeBg: async () => ({ destroy: () => {} }) }));

describe("the room right after a hatch (F7)", () => {
  it("keeps the room's picture over the scene until the scene's first frame is drawn", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      observe() {}
      disconnect() {}
    };
    const { RoomScene } = await import("./RoomScene");
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const bgs = { day: "art/day.png", evening: "art/evening.png", night: "art/night.png" };
    await act(async () =>
      root.render(
        createElement(RoomScene, { bgs, phase: "day", others: [] } as unknown as Parameters<typeof RoomScene>[0]),
      ),
    );
    // Pixi is still starting: the room's picture stands in, never an empty green box
    const wait = host.querySelector<HTMLElement>(".room-wait");
    expect(wait, "the room's picture, not an empty green box").not.toBeNull();
    expect(wait!.style.backgroundImage).toContain("art/day.png");
    expect(host.querySelector(".room-scene")?.getAttribute("data-ready")).toBeNull();
    // Pixi up: the first frame is drawn at once and the picture goes with it
    await act(async () => startPixi());
    await vi.waitFor(() => expect(host.querySelector(".room-scene")?.getAttribute("data-ready")).toBe("1"));
    expect(rendered.length, "the first frame drawn without waiting for the ticker").toBeGreaterThan(0);
    expect(host.querySelector(".room-wait")).toBeNull();
    act(() => root.unmount());
    host.remove();
  });
});
