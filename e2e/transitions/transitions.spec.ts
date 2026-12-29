/**
 * the screen changes recorded by hand (T01 the hatch and the room on a fresh load, T02 every tab, T04
 * teaching, T06 a story taken and a quest handed in), recorded on every push with helpers/frames.ts on a production
 * build of the game, served by `vite preview` against the suite's fork and server. Each moment fails on:
 *   - a blank room: the room's box shown with nothing drawn in it, for any frame;
 *   - a half-drawn room: the room's picture standing in without the pet for longer than a placeholder may (100 ms),
 *     except on a fresh load, where the picture stands until the scene's first frame by design (F7's fix);
 *   - a placeholder (a waiting card, busy dots) shown longer than 100 ms, a screen coming back, a wrong name in the
 *     header, or a jump in the layout the player did not cause (frames.ts's own thresholds);
 *   - at normal speed, a press whose next painted frame came later than 100 ms after it (the browser's own Event
 *     Timing).
 * Two looks: a phone in English at normal speed, held to all of the above, and a phone in Chinese with the processor four
 * times slower and Fast 3G (the slowed run), held to the room never blank or half-drawn, no screen coming back
 * and no wrong name; there the waiting cards, jumps and press timings are recorded in its summary, not failed: a slowed
 * phone still shows sheets growing as their parts arrive.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { RABBY_GAME_PORT } from "../harness/run";
import { answers, start, stop, waitFor, type Started } from "../harness/procs";
import { expect, patPet, test, zoneWithHour } from "../fixtures";
import { type Moment, MomentRecorder } from "../helpers/frames";

/** a press answered later than this, at normal speed, fails */
const PRESS_MS = 100;
/**
 * and later than this many of the page's own frames. Event Timing's duration runs to the next frame painted, so
 * it is counted in the device's frames: 100 ms is six frames on a 60 Hz phone, but a CI runner drawing without a GPU
 * paints about one frame in 39 ms, and the same build passed and failed there by runner (bisect of 2026-12-08: 57ade66a
 * failed at 152 ms, two later commits passed). Four frames is stricter than 100 ms on a phone, so the bar is the larger
 * of the two: 100 ms where frames are fast, four frames where the machine paints slowly.
 */
const PRESS_FRAMES = 4;
/** Event Timing rounds a duration to 8 ms, so a press answered in 100 ms can be reported as 104: the bar is the step above */
const TIMING_STEP_MS = 8;
/** the game's own handling of a press on the main thread, ms: it does not depend on painting, so it holds everywhere */
const PRESS_WORK_MS = 50;
const OUT = join(__dirname, "..", "..", "test-results-transitions", "moments");

let site = "";
let preview: Started | null = null;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ run }) => {
  test.setTimeout(10 * 60_000);
  const web = join(__dirname, "..", "..", "apps", "web");
  const vite = join(web, "node_modules", "vite", "bin", "vite.js");
  const dist = join(run.dir, "transitions-dist");
  // the game as a player gets it: built for production, no built-in key, the suite's server and fork
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    VITE_CHAIN: "rehearsal",
    VITE_RPC: run.fork.rpc,
    VITE_API_URL: run.api,
    VITE_LIVE_URL: `${run.api.replace("http", "ws")}/live`,
  };
  delete env.VITE_DEV_KEY;
  const built = spawnSync(process.execPath, [vite, "build", "--outDir", dist, "--emptyOutDir"], {
    cwd: web,
    env,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  writeFileSync(join(run.dir, "transitions-build.log"), `${built.stdout}\n${built.stderr}`);
  if (built.status !== 0) throw new Error(`the build failed: ${(built.stderr || built.stdout).slice(-800)}`);
  // the port the suite's server lets in (harness/run.ts), so the build reaches it as a deployed site reaches its own
  preview = start(
    "transitions-preview",
    process.execPath,
    [vite, "preview", "--outDir", dist, "--port", String(RABBY_GAME_PORT), "--strictPort", "--host", "localhost"],
    { cwd: web, env, log: join(run.dir, "transitions-preview.log") },
  );
  site = `http://localhost:${RABBY_GAME_PORT}`;
  await waitFor("the build's preview", () => answers(`${site}/play.html`), 120_000, preview.log);
});

test.afterAll(() => {
  if (preview) stop(preview);
});

interface TLook {
  name: string;
  lang: "en" | "zh";
  scheme: "light" | "dark";
  slow: boolean;
}
const LOOKS: TLook[] = [
  { name: "phone-light-en-normal", lang: "en", scheme: "light", slow: false },
  { name: "phone-dark-zh-slow", lang: "zh", scheme: "dark", slow: true },
];

/** What a moment shows that fails it (see the file's head). */
/** What fails a moment in every look, and what only at normal speed (the file's head). */
const ALWAYS = ["blank", "half-drawn", "screen-back", "name"];
const AT_NORMAL_SPEED = ["placeholder", "layout-shift"];

function problems(m: Moment, look: TLook, o: { freshLoad?: boolean } = {}): string[] {
  const out = m.flags
    .filter((f) => ALWAYS.includes(f.kind) || (!look.slow && AT_NORMAL_SPEED.includes(f.kind)))
    .filter((f) => !(o.freshLoad && f.kind === "half-drawn"))
    .map((f) => `${f.kind} at ${Math.round(f.at)} ms: ${f.what.slice(0, 200)}`);
  if (!look.slow) {
    const bar = Math.max(PRESS_MS, PRESS_FRAMES * (m.frameMs ?? 0));
    const limit = Math.ceil(bar / TIMING_STEP_MS) * TIMING_STEP_MS;
    for (const p of m.pressPaint ?? []) {
      if (p.ms > limit)
        out.push(
          `press on ${p.what} (${p.name}) answered in ${p.ms} ms, over ${limit} (${PRESS_MS} ms or ${PRESS_FRAMES} frames of ${m.frameMs?.toFixed(1)} ms)`,
        );
      if (p.work > PRESS_WORK_MS)
        out.push(`press on ${p.what} (${p.name}) took ${p.work} ms of the game's own work, over ${PRESS_WORK_MS}`);
    }
  }
  return out;
}

for (const look of LOOKS)
  test(`the hatch, the tabs, teaching and a quest handed in, frame by frame (${look.name})`, async ({ browser }) => {
    const dir = join(OUT, look.name);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const NAME = look.lang === "zh" ? "团团" : "Momo";
    const t = (en: string, zh: string) => (look.lang === "zh" ? zh : en);
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      colorScheme: look.scheme,
      locale: look.lang === "zh" ? "zh-CN" : "en-US",
      // the pet's morning (its day follows its owner's zone), so the day's care errand, whichever it is, can be done
      timezoneId: zoneWithHour(8, 10),
    });
    await ctx.addInitScript(
      `if (location.protocol.startsWith("http")) localStorage.setItem('lingxi.lang', '${look.lang}');`,
    );
    // the game's clock is the suite server's, moved on a day only when a day's errands are not ones the suite can do
    let dayAhead = 0;
    await ctx.route("**/api/time", (r) => r.fulfill({ json: { now: Date.now() + dayAhead * 86_400_000 } }));
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 200)));
    page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));

    const found: Record<string, string[]> = {};
    const moments: Moment[] = [];
    /** records one change; `act` plays it; its frames are deleted after, its flagged frames and probe kept */
    const moment = async (row: string, name: string, act: () => Promise<void>, o: { freshLoad?: boolean } = {}) => {
      const r = new MomentRecorder(page, dir, `${row}-${name}`, {
        lang: look.lang,
        name: NAME,
        slow: look.slow,
        acrossReloads: !!o.freshLoad,
      });
      await r.start();
      await act();
      await page.waitForTimeout(800);
      const m = await r.stop();
      rmSync(join(m.dir, "frames"), { recursive: true, force: true });
      moments.push(m);
      const p = problems(m, look, o);
      if (p.length) found[`${row}-${name}`] = p;
    };
    /** closes the open sheet with its own close button (Esc when it has none) and waits until it has gone */
    const closeSheet = async () => {
      const x = page.locator(".sheet .shead .round-btn").last();
      if (await x.count()) await x.click();
      else if (await page.locator(".sheet").count()) await page.keyboard.press("Escape");
      await page.locator(".sheet").first().waitFor({ state: "detached", timeout: 20_000 });
      await page.waitForTimeout(400);
    };
    const dismiss = async () => {
      for (let i = 0; i < 5; i++) {
        if (await page.locator(".fam-modal").count())
          await page
            .locator(".fam-modal button")
            .last()
            .click()
            .catch(() => {
              // a dialog that closed itself between the look and the press: the loop looks again
            });
        else if (await page.locator(".welcome-card").count())
          await page
            .locator(".welcome-card .btn")
            .last()
            .click()
            .catch(() => {
              // as above
            });
        else return;
        await page.waitForTimeout(400);
      }
    };
    const openTab = async (tab: string) => {
      await page.locator(`.tab[data-hint=tab-${tab}]`).click();
      await page.locator(".sheet").first().waitFor({ timeout: 20_000 });
      await page.waitForTimeout(700);
    };
    const act = (id: string) => page.locator(`.act[data-hint=${id}]`);

    // the egg screen to home, a first visit in a fresh browser
    await page.goto(`${site}/play.html`);
    await page.locator(".hatch").first().waitFor({ timeout: 120_000 });
    await page.locator("div[data-prerender]").waitFor({ state: "detached", timeout: 120_000 });
    // the name is typed before the moment: the change recorded is the press to the room (a filled field is not a
    // player's input to the browser, so the name's line resizing as it is filled would read as a jump nobody caused)
    await page.fill("#pet-name", NAME);
    await page.waitForTimeout(500);
    await moment("T01", "hatch", async () => {
      await page.click(".hatch-go");
      await page.locator(".room-scene[data-ready]").waitFor({ timeout: 120_000 });
      await page.waitForTimeout(3_000);
    });
    await dismiss();
    // T01 on a fresh load: the page opened again straight to home
    await moment(
      "T01",
      "reload-home",
      async () => {
        await page.reload();
        await page.locator(".room-scene[data-ready]").waitFor({ timeout: 120_000 });
        await page.waitForTimeout(2_000);
      },
      { freshLoad: true },
    );
    await dismiss();
    // the game warms its sheets a moment after it is up: a player's first tap comes after that
    await page.waitForTimeout(4_000);

    // every part opened (day one keeps some shut), as "Open everything now" does
    await page.locator(".tab[data-hint=tab-map]").click();
    // day one's locked Map answers with the reveal card (or, once open, the Map sheet): waited for, so what follows acts
    // on it (on the slowed phone it came after a fixed wait had passed)
    await page.locator(".reveal-card, .sheet").first().waitFor({ timeout: 20_000 });
    const reveal = page.locator(".reveal-card").getByRole("button", { name: t("Open everything now", "现在全部打开") });
    if (await reveal.count()) {
      await reveal.click();
      await page.locator(".reveal-card").waitFor({ state: "detached", timeout: 20_000 });
    }
    await page
      .locator(".sheet")
      .first()
      .waitFor({ timeout: 5_000 })
      .catch(() => {
        // opening everything may leave no sheet open: nothing to close then
      });
    await closeSheet();
    await dismiss();

    // every tab, open and close
    for (const tab of ["map", "bag", "mind", "spar", "me"]) {
      await moment("T02", `tab-${tab}`, async () => {
        await page.locator(`.tab[data-hint=tab-${tab}]`).click();
        await page.locator(".sheet").first().waitFor({ timeout: 20_000 });
        await page.waitForTimeout(1_500);
        await closeSheet();
      });
      await dismiss();
    }

    // teaching, Pet School's first lesson, then a rule built from chips (typed teaching costs the project)
    await moment("T04", "school-lesson", async () => {
      await openTab("mind");
      await page.locator(".levels .level-head[data-hint=teach]").first().click();
      await page.locator(".proposal").waitFor({ timeout: 30_000 });
      await page.waitForTimeout(800);
      await page.locator(".proposal button[data-hint=teach]").click();
      await page.waitForTimeout(3_000);
    });
    await dismiss();
    await closeSheet();
    await moment("T04", "built-rule", async () => {
      await openTab("mind");
      await page.locator("details.build summary").click();
      await page.waitForTimeout(500);
      const builder = page.locator(".builder");
      await builder.locator(".vals").nth(1).locator(".val").nth(1).click();
      await builder.locator(".btn.primary", { hasText: t("Preview", "预览") }).click();
      await page.locator(".proposal").waitFor({ timeout: 30_000 });
      await page.waitForTimeout(800);
      await page.locator(".proposal button[data-hint=teach]").click();
      await page.waitForTimeout(3_000);
    });
    await dismiss();
    await closeSheet();

    // a story offered by the pet's bubble and taken; the quest book; a quest handed in from the book
    await moment("T06", "story-offer-take", async () => {
      const bubble = page.locator("[aria-label*='wants to say something'], [aria-label*='想说']").first();
      await bubble.waitFor({ timeout: 30_000 });
      await bubble.click({ force: true });
      await page.locator(".fam-modal").waitFor({ timeout: 15_000 });
      for (let i = 0; i < 12 && !(await page.locator(".fam-modal .row .btn.primary").count()); i++) {
        await page.locator(".fam-modal .qd-bubble").click();
        await page.waitForTimeout(500);
      }
      await page.waitForTimeout(600);
      await page.locator(".fam-modal .row .btn.primary").click();
      await page.waitForTimeout(1_500);
    });
    await dismiss();
    await moment("T06", "quest-book", async () => {
      await page.locator(".tcard-errands").click();
      await page.locator(".sheet").first().waitFor({ timeout: 20_000 });
      await page.waitForTimeout(1_500);
      await closeSheet();
    });
    // the day's care errand is one of five (a morning meal, a bath, three pats, a nap, a game), picked by the player's
    // seed: each is given as a player gives it, then the errand is handed in from the book
    // a game is the one care errand that needs a whole game played; on such a day the player comes back the next day,
    // as a player who did not feel like a game would
    const careToday = async () =>
      page.evaluate(
        () =>
          (
            JSON.parse(localStorage.getItem("lingxi.world.v1") ?? "{}") as {
              quests?: { today?: { offered?: string[] } };
            }
          ).quests?.today?.offered ?? [],
      );
    for (let d = 0; d < 6 && (await careToday()).includes("d-game"); d++) {
      dayAhead += 1;
      await page.reload();
      await page.locator(".room-scene[data-ready]").waitFor({ timeout: 120_000 });
      await page.waitForTimeout(1_500);
      await dismiss();
    }
    for (let i = 0; i < 3; i++) await patPet(page);
    await act("feed").click();
    const food = page.locator(".sheet").getByRole("button", { name: /^(Feed|喂食)[:：]/ });
    await food.first().waitFor({ timeout: 20_000 });
    await food.first().click();
    await page.waitForTimeout(800);
    await closeSheet();
    for (const id of ["clean", "play", "sleep", "sleep"]) {
      if (!(await act(id).isEnabled())) continue;
      await act(id).click();
      await page.waitForTimeout(1_500);
      if (await page.locator(".sheet").count()) await closeSheet();
    }
    await dismiss();
    let handedIn = false;
    await moment("T06", "hand-in", async () => {
      await page.locator(".tcard-errands").click();
      await page.locator(".sheet").first().waitFor({ timeout: 20_000 });
      await page.waitForTimeout(1_200);
      const handIn = page.getByRole("button", { name: t("Hand it in", "交任务") }).first();
      if (await handIn.count()) {
        await handIn.scrollIntoViewIfNeeded();
        await handIn.click();
        handedIn = true;
        await page.waitForTimeout(2_500);
      }
      await dismiss();
      await closeSheet();
    });

    writeFileSync(
      join(dir, "summary.json"),
      JSON.stringify(
        {
          look: look.name,
          handedIn,
          errors,
          found,
          // a slowed look's waiting cards and jumps, recorded only
          recorded: look.slow
            ? Object.fromEntries(
                moments
                  .map((m) => [m.name, m.flags.filter((f) => AT_NORMAL_SPEED.includes(f.kind))] as const)
                  .filter(([, f]) => f.length),
              )
            : {},
          moments: moments.map(({ dir: _d, ...m }) => m),
        },
        null,
        1,
      ),
    );
    await ctx.close();
    expect(handedIn, "a quest was handed in from the quest book").toBe(true);
    expect(found, "no blank or half-drawn room, no jump, no slow press").toEqual({});
    expect(errors, "no console or page errors").toEqual([]);
  });
