/**
 * R101: the pet's name in the room's header is never cut inside a word while a smaller size would hold it. On a 390 px
 * phone "Numibo" was drawn "Numib" over "o" (R75's overflow-wrap, meant to put a two-word name on two lines, broke
 * one-word names too). The name now steps down from its own size to a 14 px floor until its longest word fits
 * (apps/web/src/play/fitName.ts); a two-word name still takes two lines at its own size; and the phone is also narrowed
 * to 360 px, the narrowest phone the game is drawn for, where the box is smallest.
 */
import { type Page } from "@playwright/test";
import { expect, hatch, test } from "../fixtures";

/** Each word of the header's name, and whether it sits on one line; and the size the name is drawn at. */
async function nameLayout(page: Page): Promise<{ words: Record<string, boolean>; size: number }> {
  return page.evaluate(() => {
    const b = document.querySelector<HTMLElement>(".who-title b")!;
    const words: Record<string, boolean> = {};
    const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode())
      for (const m of (n.textContent ?? "").matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(n, m.index);
        range.setEnd(n, m.index + m[0].length);
        words[m[0]] = new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size === 1;
      }
    return { words, size: parseFloat(getComputedStyle(b).fontSize) };
  });
}

for (const width of [390, 360]) {
  test(`a one-word name is drawn whole in the header, a two-word one wraps between its words (phone, ${width} px) (R101)`, async ({
    player,
  }) => {
    const p = await player({ lang: "en", scheme: "light", size: "phone" });
    await p.page.setViewportSize({ width, height: 844 });
    await hatch(p, "Numibo");
    await expect
      .poll(async () => (await nameLayout(p.page)).words, { message: "Numibo, whole" })
      .toEqual({ Numibo: true });
    const one = await nameLayout(p.page);
    expect(one.size, "smaller than its own size, never under the floor").toBeGreaterThanOrEqual(14);
    expect(one.size).toBeLessThanOrEqual(18);
    await p.page.locator(".top").screenshot({ path: test.info().outputPath(`name-numibo-${width}.png`) });

    // a second pet with a two-word name, in a fresh page: it wraps between its words, at the name's own size
    await p.page.evaluate(() => localStorage.clear());
    await hatch(p, "Piggy Jay");
    await expect
      .poll(async () => (await nameLayout(p.page)).words, { message: "Piggy Jay, each word whole" })
      .toEqual({ Piggy: true, Jay: true });
    expect((await nameLayout(p.page)).size, "a name that fits keeps its own size").toBe(18);
  });
}

/** What the header's name draws, at what size, in how many lines, and how much of it the box hides below. */
async function drawn(page: Page) {
  return page.evaluate(() => {
    const b = document.querySelector<HTMLElement>(".who-title b")!;
    const range = document.createRange();
    range.selectNodeContents(b);
    return {
      shown: b.textContent ?? "",
      heading: document.querySelector(".who-title")!.getAttribute("aria-label"),
      lines: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size,
      hidden: b.scrollHeight - b.clientHeight,
    };
  });
}

test("a name that needs three lines at its own size steps down to two, every word whole; nothing shows below (R104)", async ({
  player,
}) => {
  const p = await player({ lang: "en", scheme: "light", size: "phone" });
  await p.page.setViewportSize({ width: 360, height: 844 });
  await hatch(p, "Ana Bo Cy Di");
  await expect.poll(async () => (await drawn(p.page)).shown).toBe("Ana Bo Cy Di");
  const four = await drawn(p.page);
  expect(four.lines, "two lines").toBeLessThanOrEqual(2);
  expect(four.hidden, "no third line under the box").toBeLessThanOrEqual(1);
  expect((await nameLayout(p.page)).words).toEqual({ Ana: true, Bo: true, Cy: true, Di: true });
});

test("the longest Chinese name a player can give is drawn whole on a phone, and on a 320 px phone it either fits or ends in an ellipsis with its whole name on the heading (R104, P7)", async ({
  player,
}) => {
  const p = await player({ lang: "zh", scheme: "dark", size: "phone" });
  // twelve characters, the longest name the game takes (NAME_MAX): on a phone the name has the header's whole first row
  const name = "小团子球球球球球球球球球";
  await hatch(p, name);
  await expect.poll(async () => (await drawn(p.page)).shown).toBe(name);
  const whole = await drawn(p.page);
  // a whole name is its own accessible name; the label is added only when the drawing is cut
  expect(whole.heading ?? whole.shown).toBe(name);
  expect(whole.lines).toBeLessThanOrEqual(2);
  expect(whole.hidden, "no third line under the box").toBeLessThanOrEqual(1);
  await p.page.locator(".top").screenshot({ path: test.info().outputPath("name-long-zh.png") });

  // the narrowest phone: whatever is drawn is a beginning of the name, never more than two lines, the heading whole
  await p.page.setViewportSize({ width: 320, height: 640 });
  await p.page.waitForTimeout(500);
  const narrow = await drawn(p.page);
  const shown = narrow.shown.endsWith("…") ? narrow.shown.slice(0, -1) : narrow.shown;
  expect(name.startsWith(shown), "a beginning of the name").toBe(true);
  expect(narrow.heading ?? narrow.shown, "the whole name for a screen reader").toBe(name);
  expect(narrow.lines).toBeLessThanOrEqual(2);
  expect(narrow.hidden, "no third line under the box").toBeLessThanOrEqual(1);
  await p.page.locator(".top").screenshot({ path: test.info().outputPath("name-long-zh-320.png") });
});
