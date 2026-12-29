/**
 * usable by everyone. axe finds nothing serious on any page or state, in both languages and both themes; the room
 * has one main landmark and one level-one heading; every control a player taps is at least 44 by 44 px; an open sheet
 * keeps the focus inside it and gives it back to the control that opened it.
 */
import { type Locator, type Page } from "@playwright/test";
import { dismiss, expect, hatch, sheet, test } from "../fixtures";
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
  // the pages the review found outside this spec
  "privacy.html",
  "terms.html",
  "404.html",
  // the founders' wall; on the run's own game it is the wall before the eggs exist
  "founders.html",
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

  test(`every control on every page is at least 44 px (${look.lang}, ${look.scheme}, ${look.size})`, async ({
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
    // the knowledge card is described by its rules, so a screen reader says them on the Tab in either mode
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
    // button on the Pet sheet, which is held to 44 px below (decision)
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

  test(`in a list, each row's button says what it acts on (${look.lang}, ${look.scheme}, ${look.size})`, async ({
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
  test(`in high-contrast mode a tick box still shows whether it is ticked (${look.lang}, ${look.scheme}, ${look.size})`, async ({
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

/**
 * The founder, season and keepsake pages and sheets, on the fork with the founder eggs, the season pass and the
 * keepsakes deployed and a month's state made as a player makes it (helpers/saleFork.ts): the founders' wall with a
 * founder, the proof page and the family tree at that founder, the numbers page's new sections, the landing's founder
 * card, the egg screen's sale card and the confirm before an egg is used, the season sheet and its pass card, the
 * courtyard, and the Pet page of the device that raised the founder (its founder row and its 成长纪念 row).
 */
const SALE_LOOKS = LOOKS;

/**
 * Presses Tab until `target` has the focus, as a keyboard player reaches it; false when `max` presses never do. The
 * target is looked up afresh at each press: a first visit's hatch screen is drawn again by the full game once it has
 * loaded (FirstVisit.tsx), which the first key pressed sets going, so a handle taken before the presses named a control
 * no longer on the page while its twin took the focus.
 */
async function tabTo(page: Page, target: Locator, max = 120): Promise<boolean> {
  const focused = () => target.evaluateAll((els) => els.some((x) => x === document.activeElement));
  for (let i = 0; i < max; i++) {
    if (await focused()) return true;
    await page.keyboard.press("Tab");
  }
  return focused();
}

/** Forty presses of Tab, then forty of Shift+Tab: whether the focus ever left `box`. */
async function focusStaysIn(page: Page, box: string): Promise<string[]> {
  const out: string[] = [];
  for (const key of ["Tab", "Shift+Tab"])
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press(key);
      if (!(await page.evaluate((b) => !!document.activeElement?.closest(b), box))) out.push(`${key} ${i + 1}`);
    }
  return out;
}

for (const look of SALE_LOOKS) {
  test(`the founder and season pages: axe finds nothing serious and every control is 44 px (${look.lang}, ${look.scheme}, ${look.size})`, async ({
    player,
    saleFork,
  }) => {
    test.setTimeout(300_000);
    const p = await player({ ...look, web: saleFork.game, init: saleFork.passWalletInit });
    const { page } = p;
    const found: Record<string, unknown> = {};
    const small: Record<string, string[]> = {};
    const pages = [
      "index.html",
      "founders.html",
      `verify.html#${saleFork.founderPet}`,
      `tree.html#${saleFork.founderPet}`,
      "numbers.html",
    ];
    for (const at of pages) {
      await page.goto(`${p.web}/${at}`);
      await page.waitForLoadState("networkidle").catch(() => undefined);
      await page.waitForTimeout(1_500);
      if (at === "founders.html") await expect(page.locator(".fw-card"), "the wall shows founder #1").toHaveCount(1);
      if (at.startsWith("verify"))
        await expect(page.getByTestId("founder-number")).toContainText(p.t("Founder #1 / 419", "创始 #1 / 419"), {
          timeout: 120_000,
        });
      // the tree at a founder shows its number
      if (at.startsWith("tree"))
        await expect(page.locator(".tl-founder").first()).toContainText(p.t("Founder #1", "创始 #1"), {
          timeout: 60_000,
        });
      if (at === "index.html") await expect(page.locator("a.l-founder"), "the landing's founder card").toBeVisible();
      const f = await seriousFindings(page);
      if (f.length) found[at] = f;
      const sm = await smallTargets(page, "body");
      if (sm.length) small[at] = sm;
    }
    expect(found).toEqual({});
    expect(small).toEqual({});
  });

  test(`the founder and season sheets: the sale card, the egg's confirm, the season sheet, the courtyard, the Pet page (${look.lang}, ${look.scheme}, ${look.size})`, async ({
    player,
    saleFork,
  }) => {
    test.setTimeout(400_000);
    const found: Record<string, unknown> = {};
    const small: Record<string, string[]> = {};
    const check = async (page: Page, where: string, scope: string) => {
      const f = await seriousFindings(page);
      if (f.length) found[where] = f;
      // the level chip is the one named exception, as in the room's own check above
      const sm = (await smallTargets(page, scope)).filter((s) => !s.startsWith("button.lv-chip"));
      if (sm.length) small[where] = sm;
    };
    // a stranger who has bought nothing: the egg screen's sale card offers to buy
    const buyer = await player({ ...look, web: saleFork.buyer });
    await buyer.page.goto(`${buyer.web}/play.html`);
    await buyer.page.locator(".hatch .founder-card .founder-buy").waitFor({ timeout: 120_000 });
    await check(buyer.page, "egg screen, sale card", ".hatch");
    // the pass holder's device, which holds egg #2: the fourth choice and its confirm
    const p = await player({ ...look, web: saleFork.game, init: saleFork.passWalletInit });
    const { page } = p;
    await page.goto(`${p.web}/play.html`);
    // a device new to this wallet learns of its egg when the player asks the card to check the wallet
    await page.locator(".hatch .founder-card .founder-held .link").click({ timeout: 120_000 });
    await page.locator(".founder-choice").waitFor({ timeout: 120_000 });
    await check(page, "egg screen, an egg held", ".hatch");
    await page.locator(".founder-choice").click();
    await page.fill("#pet-name", p.t("Rose", "小蔷"));
    await page.click(".hatch-go");
    await page.locator(".founder-confirm").waitFor();
    await check(page, "the egg's confirm", ".founder-confirm");
    await page.locator(".founder-confirm .btn:not(.primary)").click();
    await expect(page.locator(".founder-confirm")).toHaveCount(0);
    // a plain pet, then the season sheet and the courtyard
    await hatch(p, p.t("Rose", "小蔷"));
    await page.locator(".season-open").click();
    await page.locator(".sheet .pass-card").waitFor({ timeout: 60_000 });
    await page.waitForTimeout(800);
    await check(page, "season sheet", ".sheet");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    const yard = page.locator(".room-act", { hasText: p.t("Courtyard", "小院") });
    await yard.waitFor({ timeout: 120_000 });
    await yard.click();
    await expect(page.locator(".room-name")).toContainText(p.t("Courtyard", "小院"));
    await page.waitForTimeout(800);
    await check(page, "courtyard", "body");
    await sheet(page, "me");
    await check(page, "Pet page, the shops' cards", ".sheet");
    // the device that raised Dawn: its founder row and its 成长纪念 row, read from X Layer
    const owner = await player({ ...look, web: saleFork.game, storageState: saleFork.owner });
    await owner.page.goto(`${owner.web}/play.html`);
    await owner.page.locator(".stage").waitFor({ timeout: 120_000 });
    await owner.page.waitForTimeout(1_200);
    await dismiss(owner.page);
    await sheet(owner.page, "me");
    await expect(owner.page.locator(".founder-row").first()).toContainText(p.t("Founder #1", "创始 #1"));
    await expect(owner.page.locator(".ks-row .ks-chain").first()).not.toContainText(p.t("Reading", "正在读取"), {
      timeout: 60_000,
    });
    await check(owner.page, "Pet page of Dawn's raiser", ".sheet");
    expect(found).toEqual({});
    expect(small).toEqual({});
  });

  test(`the founder and season dialogs by keyboard: the egg's confirm, buying, the season sheet, making a keepsake (${look.lang}, ${look.scheme}, ${look.size})`, async ({
    player,
    saleFork,
  }) => {
    test.setTimeout(400_000);
    // the egg's confirm: reached by Tab, it takes the focus, keeps it, says what it is, and gives it back
    const p = await player({ ...look, web: saleFork.game, init: saleFork.passWalletInit });
    const { page } = p;
    await page.goto(`${p.web}/play.html`);
    // a device new to this wallet learns of its egg when the player asks the card to check the wallet, by keyboard
    const checkWallet = page.locator(".hatch .founder-card .founder-held .link");
    await checkWallet.waitFor({ timeout: 120_000 });
    expect(await tabTo(page, checkWallet), "the card's wallet check is reached by Tab").toBe(true);
    await page.keyboard.press("Enter");
    await page.locator(".founder-choice").waitFor({ timeout: 120_000 });
    expect(await tabTo(page, page.locator(".founder-choice")), "the fourth choice is reached by Tab").toBe(true);
    await page.keyboard.press("Enter");
    await page.fill("#pet-name", p.t("Rose", "小蔷"));
    expect(await tabTo(page, page.locator(".hatch-go")), "the hatch button is reached by Tab").toBe(true);
    await page.keyboard.press("Enter");
    const confirm = page.getByRole("dialog", { name: p.t("Use founder egg #2?", "用掉创始蛋 #2？") });
    await expect(confirm, "the confirm is a dialog named by its question").toBeVisible();
    await expect
      .poll(() => page.evaluate(() => !!document.activeElement?.closest(".founder-confirm")), {
        message: "it took the focus",
      })
      .toBe(true);
    expect(await focusStaysIn(page, ".founder-confirm"), "the focus stays in the confirm").toEqual([]);
    await expect(confirm.getByRole("button", { name: p.t("Use egg #2", "用蛋 #2") })).toBeVisible();
    expect(await tabTo(page, confirm.getByRole("button", { name: p.t("Not now", "先不用") }), 10)).toBe(true);
    await page.keyboard.press("Enter");
    await expect(confirm).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.classList.contains("hatch-go") ?? false), {
        message: "the focus is back on the hatch button",
      })
      .toBe(true);

    // buying an egg by keyboard, on the game of a wallet that has bought nothing: the outcome is announced
    const b = await player({ ...look, web: saleFork.buyer });
    await b.page.goto(`${b.web}/play.html`);
    const card = b.page.locator(".hatch .founder-card");
    await card.locator(".founder-buy").waitFor({ timeout: 120_000 });
    // with room for two, how many is a radio group, reached by Tab and named; with room for one there is no choice
    if (await card.locator(".founder-qty").count()) {
      await expect(card.getByRole("radiogroup", { name: p.t("How many", "买几颗") })).toBeVisible();
      expect(await tabTo(b.page, card.locator(".founder-qty [role=radio][aria-checked=true]"))).toBe(true);
      await expect(card.getByRole("radio", { name: "1" })).toHaveAttribute("aria-checked", "true");
    }
    const buy = card.locator(".founder-buy .btn.primary");
    expect(await tabTo(b.page, buy, 10), "the buy button is reached by Tab").toBe(true);
    await expect(buy, "the buy button says what it does").toHaveAccessibleName(/OKB/);
    await b.page.keyboard.press("Enter");
    await expect(card.getByRole("status").filter({ hasText: /#\d/ }), "the egg bought is announced").toBeVisible({
      timeout: 300_000,
    });

    // the season sheet, opened from the home screen's season line by keyboard, gives the focus back when closed
    await hatch(p, p.t("Rose", "小蔷"));
    const line = page.locator(".season-open");
    expect(await tabTo(page, line), "the season line is reached by Tab").toBe(true);
    await page.keyboard.press("Enter");
    await page.locator(".sheet .pass-card").waitFor({ timeout: 60_000 });
    await page.waitForTimeout(600);
    expect(await focusStaysIn(page, ".sheet"), "the focus stays in the season sheet").toEqual([]);
    const passBtn = page.locator(".sheet .pass-card button").first();
    expect(await tabTo(page, passBtn, 60), "the pass card's controls are reached by Tab").toBe(true);
    await page.keyboard.press("Escape");
    await expect(page.locator(".sheet")).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.classList.contains("season-open") ?? false), {
        message: "the focus is back on the season line",
      })
      .toBe(true);

    // making a keepsake: Dawn's raiser a month on (the game's clock answered ahead, as journeys 6 and 14 do)
    const o = await player({ ...look, web: saleFork.game, storageState: saleFork.owner });
    await o.page.route("**/api/time", (r) => r.fulfill({ json: { now: Date.now() + 31 * 86_400_000 } }));
    await o.page.goto(`${o.web}/play.html`);
    await o.page.locator(".stage").waitFor({ timeout: 120_000 });
    await o.page.waitForTimeout(1_500);
    await dismiss(o.page);
    for (let i = 0; i < 4 && (await o.page.locator("[aria-modal=true]:not(.sheet)").count()); i++) {
      await o.page.keyboard.press("Escape");
      await o.page.waitForTimeout(400);
      await dismiss(o.page);
    }
    // the Pet tab opened by keyboard, its shops and extras left folded: a player Tabs down from the sheet's top
    // to its 成长纪念 row. Unfolding them (the sheet helper does, to reach the shops) put the focus on the fold's own
    // button at the sheet's foot, from where 200 presses went on through the studio's grid and never came round, and
    // on a phone scrolled the row out of the reach of its lazily drawn panel, so it was never drawn
    await o.page.keyboard.press("Escape");
    await o.page.waitForTimeout(300);
    const petTab = o.page.locator(".tab[data-hint=tab-me]");
    await petTab.focus();
    await o.page.keyboard.press("Enter");
    await o.page.locator(".sheet").waitFor();
    // the row is a panel drawn as it nears the view (<Lazy>): on a phone it starts out of reach, and the player scrolls
    // down to it, which leaves the focus where it is
    for (let i = 0; i < 20 && !(await o.page.locator(".ks-row").count()); i++) {
      await o.page.locator(".sheet").hover();
      await o.page.mouse.wheel(0, 300);
      await o.page.waitForTimeout(250);
    }
    const make = o.page.locator(".ks-day.is-ready .btn.primary").first();
    await make.waitFor({ timeout: 60_000 });
    expect(await tabTo(o.page, make, 200), "the make button is reached by Tab").toBe(true);
    await expect(make).toHaveAccessibleName(/OKB/);
    await o.page.keyboard.press("Enter");
    // a Latin name in Chinese is spaced from the words around it (fbccd279), in the question too
    const ask = o.page.getByRole("dialog", { name: p.t("Make Dawn's Full month keepsake?", "制作 Dawn 的满月纪念？") });
    await expect(ask, "the confirm is a dialog named by its question").toBeVisible();
    await expect(ask).toHaveAccessibleDescription(/OKB/);
    expect(await focusStaysIn(o.page, '[aria-labelledby="ks-make-h"]'), "the focus stays in the confirm").toEqual([]);
    expect(await tabTo(o.page, ask.getByRole("button", { name: p.t("Not now", "先不了") }), 10)).toBe(true);
    await o.page.keyboard.press("Enter");
    await expect(ask).toHaveCount(0);
    expect(await make.evaluate((x) => x === document.activeElement), "the focus is back on the make button").toBe(true);
  });
}
