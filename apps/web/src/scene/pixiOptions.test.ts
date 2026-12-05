// @vitest-environment happy-dom
/**
 * Pixi's accessibility layer, as the game starts it (pixiOptions.ts): with Pixi's defaults a scene switched on by one
 * Tab and then destroyed leaves a Tab listener behind that reads the destroyed renderer; started as the game starts it,
 * no Tab before or after the scene is destroyed throws.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AccessibilitySystem } from "pixi.js";
import { afterEach, describe, expect, it } from "vitest";
import { PIXI_BASE } from "./pixiOptions";

type Options = Record<string, unknown>;

const thrown: unknown[] = [];
// a listener's error reaches the page as an error event in a browser; happy-dom throws it from dispatchEvent instead
const onError = (e: ErrorEvent) => {
  thrown.push(e.error ?? e.message);
  e.preventDefault();
};
afterEach(() => {
  window.removeEventListener("error", onError);
  thrown.length = 0;
});

/** a scene's accessibility layer on a stand-in renderer: started, tabbed into, destroyed, then tabbed past */
function tabAfterDestroy(options: Options): unknown[] {
  window.addEventListener("error", onError);
  const canvas = document.createElement("canvas");
  document.body.appendChild(canvas);
  const renderer = {
    view: { canvas },
    runners: { postrender: { add: () => {}, remove: () => {} } },
    lastObjectRendered: null,
  };
  const desktop = { any: false, phone: false, tablet: false, android: { device: false }, apple: { device: false } };
  const layer = new AccessibilitySystem(renderer as never, desktop as never);
  layer.init(options as never);
  const tab = () => {
    try {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", keyCode: 9 } as KeyboardEventInit));
    } catch (e) {
      thrown.push(e);
    }
  };
  tab();
  layer.destroy();
  tab();
  canvas.remove();
  return [...thrown];
}

describe("Pixi's accessibility layer in the game's scenes", () => {
  it("with Pixi's defaults, a Tab after the scene is destroyed reads the destroyed renderer (the defect)", () => {
    const errors = tabAfterDestroy({});
    expect(errors.map(String).join("\n")).toMatch(/reading 'view'/);
  });

  it("as the game starts it, no Tab throws, before or after the scene is destroyed", () => {
    expect(tabAfterDestroy(PIXI_BASE)).toEqual([]);
  });
});

describe("every Pixi app the game starts", () => {
  it("starts from PIXI_BASE (the room, warmed or not, and the landing's hero)", () => {
    const at = (f: string) => readFileSync(join(import.meta.dirname, "..", f), "utf8");
    expect(at("scene/RoomScene.tsx")).toMatch(/const APP_OPTIONS = \([^)]*\) => \(\{\s*\.\.\.PIXI_BASE,/);
    expect(at("scene/RoomScene.tsx").match(/\.init\(/g)?.length).toBe(
      at("scene/RoomScene.tsx").match(/\.init\(APP_OPTIONS\(/g)?.length,
    );
    expect(at("landing/HeroScene.tsx")).toMatch(/app\.init\(\{\s*\.\.\.PIXI_BASE,/);
    const apps = (["scene/RoomScene.tsx", "landing/HeroScene.tsx"] as const).map(
      (f) => at(f).match(/new Application\(/g)?.length ?? 0,
    );
    expect(
      apps.reduce((a, b) => a + b, 0),
      "no other Pixi app was added without this check",
    ).toBe(3);
  });
});
