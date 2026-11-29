/**
 * R99, R103: a press the first visit's handover splits lands exactly once, in a real browser. The handover swaps the
 * hatch screen for the full game's whenever React commits it (FirstVisit.tsx), so a press can begin on the old screen's
 * control and end on the new one's. A mouse's press and a Space press then did nothing (R99); the watcher finishes them.
 * A touch the browser finishes itself, clicking the control under the finger when the tap ends, so the watcher must add
 * nothing there: it did, and a split tap acted twice (R103). The fake DOM of the unit tests makes no click of its own for
 * a tap, so this is played in Chromium, with the screen swapped between the press and its release.
 */
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

/** The watcher as the page runs it: its own source, with no imports, made plain JavaScript, its exports on `HF`. */
const watcher = `var HF = (function () { var exports = {}; ${
  ts.transpileModule(readFileSync(join(__dirname, "../../apps/web/src/play/handoverFocus.ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
} return exports; })();`;

/** One hatch screen with one switch; `swap()` draws it again, as the handover does, the old switch gone. */
const PAGE = `<!doctype html><html><head><meta name="viewport" content="width=device-width"></head><body>
<main class="hatch"><button type="button" role="switch" class="instinct" aria-checked="false"
 style="width:200px;height:80px;margin:40px">Hug</button></main>
<script>${watcher}</script>
<script>
  window.clicks = [];
  const wire = () => {
    const b = document.querySelector(".instinct");
    b.dataset.screen = String((window.screens = (window.screens || 0) + 1));
    b.addEventListener("click", (e) => window.clicks.push("screen " + b.dataset.screen + (e.isTrusted ? " browser" : " watcher")));
  };
  wire();
  window.swap = () => {
    const m = document.querySelector("main.hatch");
    m.replaceWith(m.cloneNode(true));
    wire();
  };
  window.stop = HF.watchHandover();
</script></body></html>`;

type Press = (page: import("@playwright/test").Page, x: number, y: number) => Promise<void>;
const KEY = { key: " ", code: "Space", windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 };

const cases: Array<{ name: string; touch: boolean; press: Press; want: string[] }> = [
  {
    name: "a tap the swap splits: the browser's own click, once",
    touch: true,
    want: ["screen 2 browser"],
    press: async (page, x, y) => {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await page.evaluate(() => (window as unknown as { swap: () => void }).swap());
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    },
  },
  {
    name: "a mouse press the swap splits: the watcher's click, once",
    touch: false,
    want: ["screen 2 watcher"],
    press: async (page, x, y) => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.evaluate(() => (window as unknown as { swap: () => void }).swap());
      await page.mouse.up();
    },
  },
  {
    name: "a Space press the swap splits: the watcher's click, once",
    touch: false,
    want: ["screen 2 watcher"],
    press: async (page) => {
      const cdp = await page.context().newCDPSession(page);
      await page.focus(".instinct");
      await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", text: " ", ...KEY });
      await page.evaluate(() => {
        (window as unknown as { swap: () => void }).swap();
        document.querySelector<HTMLElement>(".instinct")!.focus();
      });
      await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...KEY });
    },
  },
  {
    name: "a tap with no swap: the browser's own click, once",
    touch: true,
    want: ["screen 1 browser"],
    press: async (page, x, y) => {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    },
  },
];

for (const c of cases)
  test(`${c.name} (R99, R103)`, async ({ browser }) => {
    const context = await browser.newContext(
      c.touch ? { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } } : {},
    );
    const page = await context.newPage();
    await page.setContent(PAGE);
    const box = (await page.locator(".instinct").boundingBox())!;
    await c.press(page, box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => (window as unknown as { clicks: string[] }).clicks)).toEqual(c.want);
    await context.close();
  });
