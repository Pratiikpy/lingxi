/**
 * A moment of the game recorded frame by frame (the plan's test step 4 for money moments): the browser's own screencast
 * of the page, every frame kept with its timestamp, and beside it a probe inside the page that writes down, on every
 * animation frame, what a person would look for: which screen is up, the pet's name in the header, every busy or
 * placeholder area, every layout shift (Chrome's own layout-shift entries), the language of what is written, and every
 * pop-up drawn over the place the player just pressed. `stop` writes the frames, the probe's log and the flags with
 * their timestamps, and copies the frames nearest each flag aside, so a person reads exactly those.
 *
 * Adapted from tapeout/video/capture/film.py's Scene (the same CDP screencast, acknowledged frame by frame); here the
 * page is the journey's own, at its own size, so what is recorded is what the player in the journey saw.
 */
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CDPSession, Page } from "@playwright/test";

export interface Flag {
  /** ms since the recording started (the probe's clock, aligned to the screencast's) */
  at: number;
  kind: "screen-back" | "name" | "placeholder" | "layout-shift" | "language" | "covered";
  what: string;
}

export interface Moment {
  name: string;
  frames: number;
  seconds: number;
  fps: number;
  /** the largest gap between two screencast frames, ms */
  maxGap: number;
  flags: Flag[];
  dir: string;
}

export interface MomentOptions {
  /** the pet's name the header should carry once a pet is shown */
  name?: string;
  lang: "en" | "zh";
}

/** The probe: runs in the page, one entry per animation frame, kept on window.__moment. */
const PROBE = `(() => {
  if (window.__moment) return;
  const S = (window.__moment = { t0: performance.now(), frames: [], shifts: [], presses: [] });
  const desc = (el) => {
    if (!el || !el.tagName) return "";
    const c = typeof el.className === "string" ? el.className.trim().split(/\\s+/).slice(0, 3).join(".") : "";
    return el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (c ? "." + c : "");
  };
  const rect = (r) => (r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null);
  const shown = (el) => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight) return false;
    const st = getComputedStyle(el);
    return st.visibility !== "hidden" && st.display !== "none" && Number(st.opacity) > 0.05;
  };
  try {
    new PerformanceObserver((l) =>
      l.getEntries().forEach((e) =>
        S.shifts.push({
          t: e.startTime - S.t0,
          v: e.value,
          input: e.hadRecentInput,
          src: (e.sources || []).map((s) => ({ n: desc(s.node), from: rect(s.previousRect), to: rect(s.currentRect) })),
        }),
      ),
    ).observe({ type: "layout-shift", buffered: false });
  } catch (e) {}
  addEventListener(
    "pointerdown",
    (e) => {
      const hit = e.target && e.target.closest ? e.target.closest("button,a,[role=button],[role=radio],input,.egg") : null;
      S.presses.push({ t: performance.now() - S.t0, x: e.clientX, y: e.clientY, what: desc(hit || e.target), r: rect(hit && hit.getBoundingClientRect()) });
    },
    true,
  );
  const OVER = ".fam-modal, [role=dialog], .founder-task, .toast, .notice, .lane-note, .room-notice";
  const BUSY = ".thinking-dots, [aria-busy=true], .v-picture-wait, .skeleton, .loading";
  const SCREENS = [".hatch", ".stage", ".founder-confirm", ".sheet", ".fam-modal"];
  let n = 0;
  const tick = () => {
    const f = { t: performance.now() - S.t0 };
    f.screens = SCREENS.filter((s) => [...document.querySelectorAll(s)].some(shown));
    const name = document.querySelector(".who-title b");
    f.name = name && shown(name) ? name.textContent.trim() : null;
    f.busy = [...document.querySelectorAll(BUSY)].filter(shown).map((el) => desc(el) + " " + (el.textContent || "").trim().slice(0, 40));
    f.over = [...document.querySelectorAll(OVER)].filter(shown).map((el) => ({ d: desc(el), r: rect(el.getBoundingClientRect()) }));
    if (n++ % 6 === 0) {
      const text = document.body.innerText || "";
      f.cjk = (text.match(/[\\u3400-\\u9fff]/g) || []).length;
      f.latin = (text.match(/[A-Za-z]{4,}/g) || []).filter((w) => !/^(Lingxi|OKB|Layer|Rabby|TapeOut|Test|Founder|BEM|FAB|http|https|localhost|html)$/i.test(w)).slice(0, 40);
    }
    S.frames.push(f);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})()`;

interface ProbeFrame {
  t: number;
  screens: string[];
  name: string | null;
  busy: string[];
  over: Array<{ d: string; r: { x: number; y: number; w: number; h: number } | null }>;
  cjk?: number;
  latin?: string[];
}
interface Probe {
  frames: ProbeFrame[];
  shifts: Array<{ t: number; v: number; input: boolean; src: unknown[] }>;
  presses: Array<{
    t: number;
    x: number;
    y: number;
    what: string;
    r: { x: number; y: number; w: number; h: number } | null;
  }>;
}

const PLACEHOLDER_MS = 100;
const COVER_MS = 3_000;

/** What a person would flag in the probe's log (see the file's head). */
export function flagsOf(p: Probe, o: MomentOptions): Flag[] {
  const flags: Flag[] = [];
  // a screen already left showing again: the main screens in order of appearance, never returning once replaced
  const left = new Set<string>();
  let main: string | null = null;
  for (const f of p.frames) {
    const now = f.screens.includes(".stage") ? ".stage" : f.screens.includes(".hatch") ? ".hatch" : null;
    if (!now || now === main) continue;
    if (left.has(now)) flags.push({ at: f.t, kind: "screen-back", what: `${now} again after ${main}` });
    if (main) left.add(main);
    main = now;
  }
  // a default or wrong name in the header
  if (o.name) {
    const wrong = new Set<string>();
    for (const f of p.frames)
      if (f.name !== null && f.name !== o.name && !wrong.has(f.name)) {
        wrong.add(f.name);
        flags.push({ at: f.t, kind: "name", what: `header says "${f.name}", the pet is "${o.name}"` });
      }
  }
  // an empty or placeholder area shown longer than 100 ms
  const since = new Map<string, number>();
  const reported = new Set<string>();
  for (const f of p.frames) {
    for (const b of f.busy) {
      if (!since.has(b)) since.set(b, f.t);
      else if (f.t - since.get(b)! > PLACEHOLDER_MS && !reported.has(b)) {
        reported.add(b);
        const end = p.frames.find((g) => g.t > f.t && !g.busy.includes(b))?.t;
        flags.push({
          at: since.get(b)!,
          kind: "placeholder",
          what: `${b} for ${end ? Math.round(end - since.get(b)!) : "the rest of the"} ms`,
        });
      }
    }
    for (const k of [...since.keys()])
      if (!f.busy.includes(k)) {
        since.delete(k);
        reported.delete(k);
      }
  }
  // a jump in layout not caused by the player's own input in the last 500 ms
  for (const s of p.shifts)
    if (!s.input && s.v >= 0.001)
      flags.push({ at: s.t, kind: "layout-shift", what: `${s.v.toFixed(4)} ${JSON.stringify(s.src).slice(0, 300)}` });
  // the wrong language
  for (const f of p.frames) {
    if (f.cjk === undefined) continue;
    if (o.lang === "en" && f.cjk > 0) flags.push({ at: f.t, kind: "language", what: `${f.cjk} Chinese characters` });
    if (o.lang === "zh" && (f.latin?.length ?? 0) > 3)
      flags.push({ at: f.t, kind: "language", what: `English words: ${f.latin!.slice(0, 8).join(" ")}` });
  }
  // a pop-up covering what the player just pressed
  for (const press of p.presses) {
    if (!press.r) continue;
    for (const f of p.frames) {
      if (f.t < press.t + 50 || f.t > press.t + COVER_MS) continue;
      const hit = f.over.find(
        (o) =>
          o.r &&
          !o.d.includes("fam-modal") &&
          o.r.x < press.r!.x + press.r!.w &&
          o.r.x + o.r.w > press.r!.x &&
          o.r.y < press.r!.y + press.r!.h &&
          o.r.y + o.r.h > press.r!.y,
      );
      if (hit) {
        flags.push({
          at: f.t,
          kind: "covered",
          what: `${hit.d} over ${press.what} pressed at ${Math.round(press.t)} ms`,
        });
        break;
      }
    }
  }
  // one flag per kind and second is enough to find the frames
  const seen = new Set<string>();
  return flags
    .sort((a, b) => a.at - b.at)
    .filter((f) => {
      const k = `${f.kind}:${Math.floor(f.at / 1000)}:${f.what.slice(0, 40)}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}

export class MomentRecorder {
  private cdp: CDPSession | null = null;
  /** each frame written to disk as it arrives (a long moment at 60 a second would not fit in memory) */
  private frames: Array<{ ms: number; file: string }> = [];
  private probe0 = 0;

  constructor(
    private page: Page,
    private dir: string,
    readonly name: string,
    private o: MomentOptions,
  ) {}

  async start(): Promise<void> {
    await this.page.evaluate(`delete window.__moment; ${PROBE}`);
    this.probe0 = Date.now();
    const dir = join(this.dir, this.name);
    mkdirSync(join(dir, "frames"), { recursive: true });
    mkdirSync(join(dir, "flagged"), { recursive: true });
    this.cdp = await this.page.context().newCDPSession(this.page);
    this.cdp.on("Page.screencastFrame", (ev) => {
      // frames named by ms since the probe started, so a flag's time finds its frame
      const ms = Math.round((ev.metadata.timestamp ?? Date.now() / 1000) * 1000 - this.probe0);
      const file = join(
        dir,
        "frames",
        `${String(this.frames.length).padStart(5, "0")}-${String(Math.max(0, ms)).padStart(7, "0")}ms.jpg`,
      );
      writeFileSync(file, Buffer.from(ev.data, "base64"));
      this.frames.push({ ms, file });
      void this.cdp?.send("Page.screencastFrameAck", { sessionId: ev.sessionId }).catch(() => {});
    });
    await this.cdp.send("Page.startScreencast", { format: "jpeg", quality: 80, everyNthFrame: 1 });
  }

  async stop(): Promise<Moment> {
    await this.cdp?.send("Page.stopScreencast").catch(() => {});
    await this.cdp?.detach().catch(() => {});
    this.cdp = null;
    const probe = (await this.page.evaluate("window.__moment").catch(() => null)) as Probe | null;
    const dir = join(this.dir, this.name);
    const named = this.frames;
    const flags = probe ? flagsOf(probe, this.o) : [];
    for (const fl of flags) {
      const near = named.reduce((a, b) => (Math.abs(b.ms - fl.at) < Math.abs(a.ms - fl.at) ? b : a), named[0]!);
      if (near)
        copyFileSync(near.file, join(dir, "flagged", `${String(Math.round(fl.at)).padStart(7, "0")}ms-${fl.kind}.jpg`));
    }
    const gaps = named.slice(1).map((f, i) => f.ms - named[i]!.ms);
    const seconds = named.length > 1 ? (named.at(-1)!.ms - named[0]!.ms) / 1000 : 0;
    const out: Moment = {
      name: this.name,
      frames: named.length,
      seconds: Math.round(seconds * 10) / 10,
      fps: seconds ? Math.round((named.length / seconds) * 10) / 10 : 0,
      maxGap: gaps.length ? Math.max(...gaps) : 0,
      flags,
      dir,
    };
    writeFileSync(join(dir, "probe.json"), JSON.stringify(probe ?? {}, null, 1));
    writeFileSync(join(dir, "flags.json"), JSON.stringify(out, null, 2));
    return out;
  }
}
