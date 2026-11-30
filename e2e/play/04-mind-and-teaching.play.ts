/**
 * Journeys 4 and 5, its mind and teaching it, in every look. The circuit view opens over the room, its numbers are the
 * pet's own, and its two downloads are the pet's own circuit: the TapeOut bytes byte for byte as the brain package
 * compiles them, and Verilog of the same circuit. Then the Mind tab: the first Pet School lesson is read, taught and
 * graded; a rule built from chips is taught; a third lesson finds the baby's two places full and says so; typed
 * teaching, off on the suite's server, says so plainly rather than failing.
 */
import { readFileSync } from "node:fs";
import { type Page } from "@playwright/test";
import { compileProgram, netlistBytes } from "../../packages/brain/src";
import { composeProgram } from "../../packages/game/src";
import { dismiss, expect, hatch, savedPet, sheet } from "../fixtures";
import { inEveryLook, snap } from "./play";

const J = "04-mind-teaching";
const lessons = async (page: Page) =>
  (((await savedPet(page)) as { lessons?: unknown[] } | null)?.lessons ?? []).length;

inEveryLook("journeys 4 and 5: read its mind, then teach it", (look) => async ({ player }) => {
  const p = await player(look);
  const { page } = p;
  await hatch(p, look.lang === "zh" ? "团团" : "Momo");
  const line = ((await savedPet(page)) as { line: "gentle" | "bold" | "curious" }).line;
  const own = netlistBytes(compileProgram(composeProgram(line, [], 0)));

  // the circuit over the room
  await page.locator(".circuit-btn").click();
  const overlay = page.locator(".circuit-overlay");
  await expect(overlay).toBeVisible();
  await page.waitForTimeout(1200);
  await snap(p, J, "circuit");
  const caption = await overlay.locator("figcaption").innerText();
  expect(caption, "the caption counts the pet's own gates").toMatch(/\d+ (gates|个门)/);
  await expect(overlay, "the rules are checked against X Layer").toContainText(
    p.t("Rules verified on X Layer", "规则已在"),
  );

  // its two downloads: the pet's own circuit
  const bytes = page.waitForEvent("download");
  await overlay.getByRole("button", { name: p.t("TapeOut bytes", "下载 TapeOut 字节") }).click();
  const got = readFileSync((await (await bytes).path())!);
  expect(Buffer.compare(got, Buffer.from(own)), "the TapeOut bytes are the circuit the brain package compiles").toBe(0);
  const verilog = page.waitForEvent("download");
  await overlay.getByRole("button", { name: p.t("Verilog", "下载 Verilog") }).click();
  const v = readFileSync((await (await verilog).path())!, "utf8");
  expect(v, "Verilog of a module").toMatch(/^\s*(\/\/.*\n)*\s*module\s+lingxi_/m);
  expect(v.trimEnd()).toMatch(/endmodule$/);
  await page.locator(".circuit-btn").click();
  await expect(overlay, "the circuit closes again").toHaveCount(0);

  // the Mind tab: nothing taught yet
  await sheet(page, "mind");
  await snap(p, J, "mind-tab", true);
  expect(await lessons(page)).toBe(0);

  // Pet School's first lesson: read, taught, graded
  await page.locator(".levels .level-head[data-hint=teach]").first().click();
  await page.locator(".proposal").waitFor();
  await snap(p, J, "school-proposal");
  await page.locator(".proposal button[data-hint=teach]").click();
  await expect.poll(() => lessons(page), { message: "the lesson is in the save" }).toBe(1);
  await expect(page.locator(".levels .level.done").first(), "the level shows as learned").toBeVisible();
  await page.waitForTimeout(800);
  await dismiss(page);
  await snap(p, J, "school-taught", true);

  // a rule built from chips: the second and last place a baby has
  await sheet(page, "mind");
  await page.locator("details.build summary").click();
  const builder = page.locator(".builder");
  await builder.locator(".vals").nth(1).locator(".val").nth(1).click();
  await builder.locator(".btn.primary", { hasText: p.t("Preview", "预览") }).click();
  await page.locator(".proposal").waitFor();
  await snap(p, J, "built-proposal");
  await page.locator(".proposal button[data-hint=teach]").click();
  await expect.poll(() => lessons(page), { message: "the built rule is in the save" }).toBe(2);
  await page.waitForTimeout(800);
  await dismiss(page);

  // full: a baby holds two, and the sheet says a new lesson takes the newest one's place
  await sheet(page, "mind");
  await expect(page.locator(".teach-choose"), "full, and what a new lesson would do").toContainText(
    p.t("has no room for another lesson yet", "暂时装不下更多课了"),
  );
  await snap(p, J, "full", true);

  // typed teaching, off on this server: said plainly, nothing breaks
  const words = page.locator(".words input, .cute-state, [class*=cute]").first();
  await expect(words).toBeVisible();
  await words.scrollIntoViewIfNeeded();
  await expect(page.locator(".teach-choose"), "the reason, said plainly").toContainText(
    p.t("Pet School and the builder", "宠物学堂"),
  );
  await snap(p, J, "words-off");
});
