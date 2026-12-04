/**
 * Journey 2, hatching: the hatch screen as a new player meets it, in every look. Each egg is chosen; the name field takes
 * what a careless or curious player types (nothing, spaces, too much, an emoji family, an invisible character, Chinese,
 * markup); shuffle reads another name from the circuit; the instincts switch on and off; then the pet hatches and the
 * save holds exactly what was chosen, and the name shows as typed, as text.
 */
import { type Page } from "@playwright/test";
import { expect, liveHatch } from "../fixtures";
import { LOOKS, inEveryLook, snap } from "./play";

const J = "02-hatch";
const name = (page: Page) => page.locator("#pet-name");
const go = (page: Page) => page.locator(".hatch-go");
const LINES = ["gentle", "bold", "curious"] as const;

inEveryLook("journey 2: hatch, every egg and every kind of name", (look) => async ({ player }) => {
  const p = await player({ ...look, firstVisit: true });
  const { page } = p;
  await page.goto(`${p.web}/play.html`);
  await liveHatch(page);
  await snap(p, J, "hatch-screen", true);

  // the three eggs: one chosen at a time
  const eggs = page.locator(".eggs [role=radio]");
  await expect(eggs).toHaveCount(3);
  for (let i = 0; i < 3; i++) {
    await eggs.nth(i).click();
    await expect(eggs.nth(i)).toHaveAttribute("aria-checked", "true");
    await expect(page.locator(".eggs [role=radio][aria-checked=true]"), "one egg at a time").toHaveCount(1);
  }
  await snap(p, J, "eggs");

  // the name the circuit suggests, and another on shuffle
  const suggested = await name(page).inputValue();
  expect(suggested.trim().length, "a name is suggested").toBeGreaterThan(0);
  await expect(page.locator(".name-from")).toContainText(p.t("The name this egg came with", "这颗蛋自己带着的名字"));
  let shuffled = suggested;
  for (let i = 0; i < 5 && shuffled === suggested; i++) {
    await page.locator(".shuffle").click();
    shuffled = await name(page).inputValue();
  }
  expect(shuffled, "shuffle reads another name").not.toBe(suggested);

  // nothing, then only spaces: the button waits
  await name(page).fill("");
  await expect(go(page)).toBeDisabled();
  await snap(p, J, "name-empty");
  await name(page).fill("    ");
  await expect(go(page), "spaces are no name").toBeDisabled();

  // too long: twelve visible characters kept
  await name(page).fill("Abcdefghijklmnopqrstuvwxyz");
  expect([...new Intl.Segmenter().segment(await name(page).inputValue())].length).toBe(12);
  await snap(p, J, "name-long");

  // an emoji family is one character; an invisible one is taken out
  await name(page).fill("👨‍👩‍👧‍👦Mo");
  expect([...new Intl.Segmenter().segment(await name(page).inputValue())].length).toBe(3);

  // the instincts switch on and off, and the first stays on
  const instincts = page.locator(".instinct[role=switch]");
  await expect(instincts).toHaveCount(4);
  for (let i = 0; i < 4; i++) {
    await instincts.nth(i).click();
    await expect(instincts.nth(i)).toHaveAttribute("aria-checked", "true");
    await instincts.nth(i).click();
    await expect(instincts.nth(i)).toHaveAttribute("aria-checked", "false");
  }
  await instincts.nth(0).click();

  // the egg this look hatches, and a name a player might type: Chinese in Chinese, markup in English
  const look_i = LOOKS.findIndex((l) => l === look);
  const line = LINES[look_i % 3]!;
  await eggs.nth(look_i % 3).click();
  // the name typed carries a zero-width space: the field may hold it, but the pet is named without it (store.ts)
  const typed = look.lang === "zh" ? "小团子" : "<b>Momo</b>";
  await name(page).fill(typed.slice(0, 2) + "​" + typed.slice(2));
  await expect(go(page)).toBeEnabled();
  await expect(go(page), "the button names the pet").toContainText(typed.slice(0, 2));
  await snap(p, J, "ready", true);
  await go(page).click();
  await page.locator(".stage").waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  await snap(p, J, "hatched");

  // the truth behind it: the save
  const save = await page.evaluate(() => {
    const r = JSON.parse(localStorage.getItem("lingxi.pets.v2") ?? "null") as {
      pets: Array<{ name: string; line: string; instincts?: number }>;
      active: number;
    };
    return r.pets[r.active]!;
  });
  expect(save, "the pet is named without the invisible character").toMatchObject({ name: typed, line, instincts: 1 });
  // the name shows as text, never as markup
  await expect(page.locator(".who-title")).toContainText(typed);
  expect(await page.locator(".who-title b b, .who-title img").count(), "no markup drawn from a name").toBe(0);
});
