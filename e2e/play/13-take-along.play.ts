/**
 * Journey 13, taking it along, in every look.
 * - Offline: after a first visit, the game opens with no network, shows the same pet, and says it is offline; back
 *   online, it carries on.
 * - The save file: made with a strong passphrase (a short one is refused first), downloaded, holding nothing readable;
 *   a second, fresh browser restores it from the hatch screen and has the same pet, by name and by birth.
 * - The handheld page opens and draws.
 * Telegram is a different door: the mini app is opened through Telegram's own WebApp object in telegram.spec and
 * handover-press.spec (journey 23), as a real Telegram client cannot be driven here.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, hatch, savedPet } from "../fixtures";
import { inEveryLook, snap } from "./play";

const J = "13-take-along";

inEveryLook("journey 13: offline, the save file, the handheld", (look) => async ({ player }) => {
  const p = await player(look);
  const { page } = p;
  const name = look.lang === "zh" ? "团团" : "Momo";
  await hatch(p, name);
  const pet = (await savedPet(page)) as { bornAt: number };

  // offline, after a first visit
  // a first visit ends with the offline copy kept: the worker controls the page and its store holds the game page
  await page.waitForFunction(
    async () =>
      !!navigator.serviceWorker?.controller &&
      (await caches.keys()).some((k) => k.startsWith("lingxi-") && k !== "lingxi-art") &&
      !!(await caches.match("play.html", { ignoreSearch: true })),
    undefined,
    { timeout: 60_000, polling: 500 },
  );
  await p.ctx.setOffline(true);
  await page.reload();
  await page.locator(".stage").waitFor({ timeout: 60_000 });
  await expect(page.locator(".who-title")).toContainText(name);
  await expect(page.locator(".offline-note"), "it says it is offline").toBeVisible();
  await snap(p, J, "offline");
  await p.ctx.setOffline(false);
  // while offline the browser refused every request and the live room's socket: those are the network's own refusals
  const offlineOnly = (e: string) => /ERR_INTERNET_DISCONNECTED|Failed to fetch|NetworkError|ERR_FAILED/.test(e);
  p.errors.splice(0, p.errors.length, ...p.errors.filter((e) => !offlineOnly(e)));
  await page.reload();
  await page.locator(".stage").waitFor({ timeout: 60_000 });
  await expect(page.locator(".offline-note"), "the note goes once online").toBeHidden({ timeout: 30_000 });

  // the save file: made, downloaded
  await page.locator(".tab[data-hint=tab-me]").click();
  await page.locator(".me-more-open").click();
  await page.locator(".sf-card").waitFor();
  await page.locator(".sf-card .btn").click();
  await page.locator(".sf-part").first().waitFor();
  await page.locator(".sf-field input").first().fill("short");
  await expect(page.locator(".sf-part").first()).toContainText(p.t("more characters", "个字符"));
  await page.locator(".btn", { hasText: p.t("Make a strong one", "生成") }).click();
  const phrase = await page.locator(".sf-field input").first().inputValue();
  await snap(p, J, "save-file");
  const downloading = page.waitForEvent("download");
  await page.locator(".sf-part .btn.primary").first().click();
  const file = join(tmpdir(), `lingxi-play-${Date.now()}.json`);
  await (await downloading).saveAs(file);
  expect(readFileSync(file, "utf8"), "nothing readable in the file").not.toContain(name);

  // a fresh browser restores it
  const q = await player({ ...look, wallet: 1 });
  await q.page.goto(`${q.web}/play.html`);
  await q.page.locator(".hatch").waitFor({ timeout: 60_000 });
  await q.page.locator(".hatch-restore").click();
  const opener = q.page.locator(".sf-part:has(input[type=file])");
  await opener.locator("input[type=file]").setInputFiles(file);
  await opener.locator("input[type=password]").fill(phrase);
  await opener.locator(".btn.primary").click();
  // it says what the file holds against what this browser has, and restores only when asked
  await expect(q.page.getByText(q.t("Check before restoring", "恢复之前先看一看")).first()).toBeVisible({
    timeout: 30_000,
  });
  await snap(q, J, "check-before-restoring");
  await q.page.getByRole("button", { name: q.t("Restore", "恢复"), exact: true }).click();
  await q.page.locator(".stage").waitFor({ timeout: 60_000 });
  await expect(q.page.locator(".who-title")).toContainText(name);
  expect(((await savedPet(q.page)) as { bornAt: number }).bornAt, "the same pet").toBe(pet.bornAt);
  await snap(q, J, "restored");

  // the handheld
  await page.goto(`${p.web}/handheld.html`);
  await expect(page.locator("canvas, svg, img").first()).toBeVisible({ timeout: 30_000 });
  await snap(p, J, "handheld", true);
});
