/**
 * P5: usable by everyone. axe finds nothing serious on any page or state, in both languages and both themes; the room
 * has one main landmark and one level-one heading; every control a player taps is at least 44 by 44 px; an open sheet
 * keeps the focus inside it and gives it back to the control that opened it.
 */
import { expect, hatch, sheet, test } from "../fixtures";
import { sameNamedRowButtons, seriousFindings, smallTargets } from "../helpers/a11y";

const LOOKS = [
  { lang: "en", scheme: "light", size: "phone" },
  { lang: "zh", scheme: "dark", size: "desktop" },
] as const;
const PAGES = [
  "index.html",
  "verify.html",
  "numbers.html",
  "tree.html",
  "agents.html",
  "handheld.html",
  "circuits.html",
  // R9: the pages the review found outside this spec
  "privacy.html",
  "terms.html",
  "404.html",
];

for (const look of LOOKS) {
  test(`axe finds nothing serious on any page (${look.lang}, ${look.scheme}, ${look.size})`, async ({ player }) => {
    test.setTimeout(240_000);
    const p = await player(look);
    const found: Record<string, unknown> = {};
    for (const page of PAGES) {
      await p.page.goto(`${p.web}/${page}`);
      await p.page.waitForLoadState("networkidle").catch(() => undefined);
      await p.page.waitForTimeout(1_500);
      const f = await seriousFindings(p.page);
      if (f.length) found[page] = f;
    }
    expect(found).toEqual({});
  });

  test(`every control on every page is at least 44 px (${look.lang}, ${look.scheme}, ${look.size}) (R9)`, async ({
    player,
  }) => {
    test.setTimeout(240_000);
    const p = await player(look);
    const small: Record<string, string[]> = {};
    for (const page of PAGES) {
      await p.page.goto(`${p.web}/${page}`);
      await p.page.waitForLoadState("networkidle").catch(() => undefined);
      await p.page.waitForTimeout(1_500);
      const s = await smallTargets(p.page, "body");
      if (s.length) small[page] = s;
    }
    expect(small).toEqual({});
  });

  test(`axe finds nothing serious in the game, the room has its landmark and heading (${look.lang}, ${look.scheme}, ${look.size})`, async ({
    player,
  }) => {
    test.setTimeout(240_000);
    const p = await player(look);
    const { page } = p;
    await page.goto(`${p.web}/play.html`);
    await page.locator(".hatch").waitFor();
    const found: Record<string, unknown> = {};
    const check = async (where: string) => {
      const f = await seriousFindings(page);
      if (f.length) found[where] = f;
    };
    await check("hatch");
    await hatch(p);
    await check("room");
    // R52: the knowledge card is described by its rules, so a screen reader says them on the Tab in either mode
    const card = page.locator("[role=region][aria-labelledby=mindcard-h]");
    if (await card.isVisible())
      await expect(card, "the knowledge card's description is its rules").toHaveAccessibleDescription(
        look.lang === "zh" ? /，就/ : /, then /,
      );
    await expect(page.locator("main"), "one main landmark in the room").toHaveCount(1);
    await expect(page.locator("h1"), "one level-one heading in the room").toHaveCount(1);
    for (const tab of ["me", "mind"]) {
      await page.locator(`.tab[data-hint=tab-${tab}]`).click();
      await page.locator(".sheet").waitFor();
      await page.waitForTimeout(600);
      await check(`sheet ${tab}`);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
    }
    expect(found).toEqual({});
  });

  test(`every control a player taps is at least 44 px (${look.lang}, ${look.scheme}, ${look.size})`, async ({
    player,
  }) => {
    test.setTimeout(240_000);
    const p = await player(look);
    const { page } = p;
    await page.goto(`${p.web}/play.html`);
    await page.locator(".hatch").waitFor();
    const small: Record<string, string[]> = {};
    const hatchSmall = await smallTargets(page, ".hatch");
    if (hatchSmall.length) small.hatch = hatchSmall;
    await hatch(p);
    // the one named exception: the level chip on the face's corner has a 34 by 44 px touch area on a phone (any 44 px
    // square there runs off the screen or takes the face's own corner); its action has a full-size twin, the Skills
    // button on the Pet sheet, which is held to 44 px below (BUILD-STATUS 325, decision)
    const roomSmall = (await smallTargets(page, "body")).filter((s) => !s.startsWith("button.lv-chip"));
    if (roomSmall.length) small.room = roomSmall;
    await page.locator(".tab[data-hint=tab-me]").click();
    await page.locator(".sheet").waitFor();
    await page.waitForTimeout(600);
    const sheetSmall = await smallTargets(page, ".sheet");
    if (sheetSmall.length) small.sheet = sheetSmall;
    await expect(
      page.locator(".sheet .lv-skills"),
      "the level chip's full-size twin is on the Pet sheet",
    ).toBeVisible();
    expect(small).toEqual({});
  });

  test(`in a list, each row's button says what it acts on (${look.lang}, ${look.scheme}, ${look.size}) (R8)`, async ({
    player,
  }) => {
    test.setTimeout(240_000);
    const p = await player(look);
    const { page } = p;
    await hatch(p);
    const alike: Record<string, string[]> = {};
    const check = async (where: string, scope: string) => {
      const f = await sameNamedRowButtons(page, scope);
      if (f.length) alike[where] = f;
    };
    await check("room", "body");
    for (const tab of ["bag", "me", "mind", "map", "spar"]) {
      await sheet(page, tab);
      await check(`sheet ${tab}`, ".sheet");
    }
    await page.keyboard.press("Escape");
    for (const [where, open] of [
      ["quests", ".tcard-errands"],
      ["collection", ".tcard-collect"],
    ] as const) {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      await page.locator(open).first().click();
      await page.locator(".sheet").waitFor();
      await page.waitForTimeout(600);
      await check(where, ".sheet");
    }
    expect(alike).toEqual({});
  });

  test(`an open sheet keeps the focus and gives it back (${look.lang}, ${look.scheme}, ${look.size})`, async ({
    player,
  }) => {
    test.setTimeout(240_000);
    const p = await player(look);
    const { page } = p;
    await hatch(p);
    const opener = page.locator(".tab[data-hint=tab-me]");
    await opener.focus();
    await page.keyboard.press("Enter");
    await page.locator(".sheet").waitFor();
    await page.waitForTimeout(600);
    // forty presses of Tab, then forty of Shift+Tab: the focus never leaves the sheet
    for (const key of ["Tab", "Shift+Tab"]) {
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press(key);
        expect(
          await page.evaluate(() => !!document.activeElement?.closest(".sheet")),
          `${key} ${i + 1} stays in the sheet`,
        ).toBe(true);
      }
    }
    await page.keyboard.press("Escape");
    await expect(page.locator(".sheet")).toHaveCount(0);
    expect(
      await page.evaluate(() => document.activeElement?.getAttribute("data-hint")),
      "the focus is back on the tab that opened it",
    ).toBe("tab-me");
  });
}

/** The elements whose drawn position, size or turn changes over `ms`: what still moves on the page. */
async function moving(page: import("@playwright/test").Page, ms = 1_200): Promise<string[]> {
  // each element is compared with itself (marked on the first read), so a notice that appears meanwhile, such as the
  // rules mark, is a new element and not a shift of every element after it
  const read = () =>
    page.evaluate(() => {
      let next = Number(document.body.dataset.mvNext ?? 0);
      const seen: Record<string, string> = {};
      for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
        if (el.getClientRects().length === 0) continue;
        if (!el.dataset.mv) el.dataset.mv = String(next++);
        seen[el.dataset.mv] =
          `${el.tagName.toLowerCase()}.${(el.className || "").toString().split(" ")[0]}|${getComputedStyle(el).transform}`;
      }
      document.body.dataset.mvNext = String(next);
      return seen;
    });
  // three looks, half the time apart: an element moves when it changed in both halves. A value that steps once in the
  // window (a care meter filling as the pet is fed, its bar set at once under reduced motion) is content, not motion
  const first = await read();
  await page.waitForTimeout(ms / 2);
  const middle = await read();
  await page.waitForTimeout(ms / 2);
  const last = await read();
  return Object.entries(last)
    .filter(
      ([id, x]) => first[id] !== undefined && middle[id] !== undefined && first[id] !== middle[id] && middle[id] !== x,
    )
    .map(([, x]) => x);
}

for (const look of [
  { lang: "en", scheme: "light", size: "phone" },
  { lang: "zh", scheme: "dark", size: "desktop" },
] as const) {
  test(`with reduced motion asked for, nothing on the page keeps moving (${look.lang}, ${look.scheme}, ${look.size})`, async ({
    player,
  }) => {
    test.setTimeout(240_000);
    const p = await player(look);
    const { page } = p;
    await page.emulateMedia({ reducedMotion: "reduce" });
    const found: Record<string, string[]> = {};
    await page.goto(`${p.web}/index.html`);
    await page.waitForTimeout(2_500);
    const landing = await moving(page);
    if (landing.length) found.landing = landing;
    await page.goto(`${p.web}/play.html`);
    await page.locator(".hatch").waitFor();
    await page.waitForTimeout(2_000);
    const hatchScreen = await moving(page);
    if (hatchScreen.length) found.hatch = hatchScreen;
    await hatch(p);
    await page.waitForTimeout(2_000);
    const room = await moving(page);
    if (room.length) found.room = room;
    expect(found).toEqual({});
  });
}

for (const look of LOOKS) {
  test(`in high-contrast mode a tick box still shows whether it is ticked (${look.lang}, ${look.scheme}, ${look.size}) (R89)`, async ({
    player,
  }) => {
    const p = await player(look);
    const { page } = p;
    await hatch(p, "Tik");
    // Windows' high-contrast themes repaint every background in the system's colours; the game's tick box drew its tick
    // as a background, so ticked and unticked became the same picture
    await page.emulateMedia({ forcedColors: "active" });
    await page.keyboard.press("Escape");
    await page.locator(".tab[data-hint=tab-spar]").click();
    const box = page.locator(".sp-cheer input");
    await box.scrollIntoViewIfNeeded();
    await expect(box).not.toBeChecked();
    // only the inside of the box, where the tick is drawn, with the focus away from it: the border's colour follows the
    // focus and the state, and on its own made the two pictures differ while the tick itself could not be seen
    const inside = async () => {
      await box.evaluate((el) => (el as HTMLElement).blur());
      const r = await box.boundingBox();
      if (!r) throw new Error("the tick box is not on screen");
      return page.screenshot({
        clip: { x: r.x + 5, y: r.y + 5, width: r.width - 10, height: r.height - 10 },
        animations: "disabled",
      });
    };
    const off = await inside();
    await box.check();
    await expect(box).toBeChecked();
    const on = await inside();
    await page.screenshot({ path: test.info().outputPath(`tick-forced-${look.lang}-${look.scheme}-${look.size}.png`) });
    expect(on.equals(off), "ticked and unticked look different").toBe(false);
  });
}
