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
  kind: "screen-back" | "name" | "placeholder" | "layout-shift" | "language" | "covered" | "blank" | "half-drawn";
  what: string;
}

export interface Moment {
  name: string;
  frames: number;
  seconds: number;
  fps: number;
  /** the largest gap between two screencast frames, ms */
  maxGap: number;
  /** each press as the browser timed it (Event Timing): from the input to the next frame painted after it, ms */
  pressPaint?: Array<{ what: string; name: string; ms: number; work: number }>;
  /**
   * the page's own frame interval in this moment, ms: the median gap between the probe's animation frames (16.7 on a
   * 60 Hz phone, about 39 on a CI runner drawing without a GPU)
   */
  frameMs?: number;
  flags: Flag[];
  dir: string;
}

export interface MomentOptions {
  /** the pet's name the header should carry once a pet is shown */
  name?: string;
  lang: "en" | "zh";
  /** the moment spans a reload or a page opened again: the probe is put on every page of it, on one clock */
  acrossReloads?: boolean;
  /**
   * plan 47 B1's slowed run: Fast 3G and a processor four times slower, for the moment only (the rest of a journey runs
   * at its own speed). Defaults to LINGXI_FRAMES_SLOW=1.
   */
  slow?: boolean;
}

/** Chrome DevTools' Fast 3G, as plan 47 B1 and the batch-3 recordings use it. */
const FAST_3G = {
  offline: false,
  latency: 562.5,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
};
const NO_THROTTLE = { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 };

/** The probe: runs in the page, one entry per animation frame, kept on window.__moment. */
const PROBE = `(() => {
  if (window.__moment) return;
  // a moment that spans a reload (acrossReloads): every page of it counts from the same start, kept in sessionStorage,
  // and what one page saw is handed to the next as it is left
  let epoch = 0;
  try { epoch = Number(sessionStorage.getItem("__momentEpoch") || 0); } catch (e) {}
  const S = (window.__moment = {
    t0: epoch ? performance.now() - (Date.now() - epoch) : performance.now(),
    frames: [], shifts: [], presses: [],
  });
  if (epoch)
    addEventListener("pagehide", () => {
      try {
        // only the moment this page was opened for: a page kept from an earlier moment must not hand its frames on
        if (sessionStorage.getItem("__momentEpoch") !== String(epoch) || window.__moment !== S) return;
        const prev = JSON.parse(sessionStorage.getItem("__momentPrev") || '{"frames":[],"shifts":[],"presses":[]}');
        for (const k of ["frames", "shifts", "presses", "events"]) prev[k] = (prev[k] || []).concat(S[k] || []);
        sessionStorage.setItem("__momentPrev", JSON.stringify(prev));
      } catch (e) {}
    });
  const desc = (el) => {
    if (!el || !el.tagName) return "";
    const c = typeof el.className === "string" ? el.className.trim().split(/\\s+/).slice(0, 3).join(".") : "";
    return el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (c ? "." + c : "");
  };
  // each pop-up gets a number for as long as it lives, so a press inside a pop-up is never counted as covered by it
  const ids = new WeakMap();
  let nextId = 0;
  const idOf = (el) => {
    if (!ids.has(el)) ids.set(el, ++nextId);
    return ids.get(el);
  };
  const rect = (r) => (r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null);
  const shown = (el) => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight) return false;
    const st = getComputedStyle(el);
    return st.visibility !== "hidden" && st.display !== "none" && Number(st.opacity) > 0.05;
  };
  const OVER = ".fam-modal, [role=dialog], .founder-task, .toast, .notice, .lane-note, .room-notice";
  // what a frame shows in the other language, read the way a person reads a frame: only text drawn inside the window
  // and not hidden; never text the page itself marks as the other language (the language switch carries lang="zh-CN"
  // in English), and never the Chinese day names the game keeps in Chinese in both languages by design (P47-6, F13:
  // the keepsake row's 满月, 百日, 周岁 and 抓周, the 长命锁, and the name 灵犀)
  const KEPT_ZH = /满月|百日|周岁|抓周|长命锁|灵犀/g;
  // the pet's own name is the player's, in whichever script they wrote it: never counted as the other language
  const skipName = () => {
    let n = window.__momentSkip || "";
    try { n = n || sessionStorage.getItem("__momentSkip") || ""; } catch (e) {}
    return n;
  };
  const visibleText = () => {
    const page = (document.documentElement.lang || "en").startsWith("zh") ? "zh" : "en";
    const parts = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const s = n.textContent;
      if (!s || !s.trim()) continue;
      const el = n.parentElement;
      if (!el || !shown(el)) continue;
      if (el.closest("script,style,noscript,[aria-hidden=true],[data-prerender]")) continue;
      const tagged = el.closest("[lang]");
      const lang = tagged ? (tagged.getAttribute("lang").startsWith("zh") ? "zh" : "en") : page;
      if (lang !== page) continue;
      parts.push({ s, el });
    }
    return parts;
  };
  // whether a node draws anything of its own (a background, a border, a shadow, its own text, a picture): a box that
  // draws nothing, such as the notice lane holding only screen-reader regions, cannot be seen to jump (HB5-6)
  const paints = (n) => {
    if (!n || n.nodeType !== 1) return n && n.nodeType === 3 ? !!n.textContent.trim() : true;
    if (/^(IMG|CANVAS|SVG|VIDEO|svg)$/.test(n.tagName)) return true;
    const st = getComputedStyle(n);
    if (st.visibility === "hidden" || Number(st.opacity) === 0) return false;
    const bg = st.backgroundColor;
    if (st.backgroundImage !== "none" || (bg && bg !== "transparent" && !bg.replace(/ /g, "").endsWith(",0)"))) return true;
    if (parseFloat(st.borderTopWidth) + parseFloat(st.borderBottomWidth) + parseFloat(st.borderLeftWidth) + parseFloat(st.borderRightWidth) > 0) return true;
    if (st.boxShadow && st.boxShadow !== "none") return true;
    return [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
  };
  // whether a moved box lies under a sheet or a dialog drawn over it (HB5-6): the home column moving behind the Mind
  // sheet on a phone is not seen; its centre, where it is now (or was, if it has gone), is looked up
  // The browser hands layout shifts to the observer a frame or more after they happen, by when the sheet the box moved
  // under may be sliding away or gone (T16: the home column moved under the teach sheet as "Teach this" was pressed,
  // and was read once the sheet had closed). So where every sheet and dialog stood is noted on each frame, and a shift
  // is judged against the sheets of the frame it happened in, not the page as the observer finds it.
  const MODAL = ".sheet, .fam-modal, [role=dialog]";
  const overlays = [];
  const noteOverlays = () => {
    const now = performance.now();
    const boxes = [...document.querySelectorAll(MODAL)]
      .filter(shown)
      .map((el) => ({ el, r: el.getBoundingClientRect() }));
    overlays.push({ t: now, boxes });
    while (overlays.length > 120) overlays.shift();
    requestAnimationFrame(noteOverlays);
  };
  requestAnimationFrame(noteOverlays);
  const overlaysAt = (t) => {
    for (let i = overlays.length - 1; i >= 0; i--) if (overlays[i].t <= t) return overlays[i].boxes;
    return null;
  };
  const covered = (s, t) => {
    const r = s.currentRect && s.currentRect.width > 0 ? s.currentRect : s.previousRect;
    if (!r || r.width <= 0) return false;
    const x = Math.min(innerWidth - 1, Math.max(0, r.x + r.width / 2));
    const y = Math.min(innerHeight - 1, Math.max(0, r.y + r.height / 2));
    const then = overlaysAt(t);
    if (then)
      return then.some(
        (o) => !(s.node && o.el.contains(s.node)) && x >= o.r.left && x <= o.r.right && y >= o.r.top && y <= o.r.bottom,
      );
    const top = document.elementFromPoint(x, y);
    const over = top && top.closest(MODAL);
    return !!over && !(s.node && over.contains(s.node));
  };
  try {
    new PerformanceObserver((l) =>
      l.getEntries().forEach((e) =>
        S.shifts.push({
          t: e.startTime - S.t0,
          v: e.value,
          input: e.hadRecentInput,
          src: (e.sources || []).map((s) => ({ n: desc(s.node), from: rect(s.previousRect), to: rect(s.currentRect) })),
          inert:
            (e.sources || []).length > 0 && (e.sources || []).every((s) => !paints(s.node) || covered(s, e.startTime)),
        }),
      ),
    ).observe({ type: "layout-shift", buffered: false });
  } catch (e) {}
  // T17 by the browser's own measure (Event Timing): from a press to the next frame painted after it was handled
  try {
    S.events = [];
    new PerformanceObserver((l) =>
      l.getEntries().forEach((e) => {
        if (!/pointerdown|pointerup|click|keydown/.test(e.name)) return;
        S.events.push({ t: e.startTime - S.t0, name: e.name, dur: Math.round(e.duration), wait: Math.round(e.processingStart - e.startTime), work: Math.round(e.processingEnd - e.processingStart), what: desc(e.target) });
      }),
    ).observe({ type: "event", durationThreshold: 16, buffered: false });
  } catch (e) {}
  addEventListener(
    "pointerdown",
    (e) => {
      const hit = e.target && e.target.closest ? e.target.closest("button,a,[role=button],[role=radio],input,.egg") : null;
      const within = [];
      let box = e.target && e.target.closest ? e.target.closest(OVER) : null;
      while (box) {
        within.push(idOf(box));
        box = box.parentElement ? box.parentElement.closest(OVER) : null;
      }
      S.presses.push({ t: performance.now() - S.t0, x: e.clientX, y: e.clientY, what: desc(hit || e.target), r: rect(hit && hit.getBoundingClientRect()), within });
    },
    true,
  );
  const BUSY = ".thinking-dots, [aria-busy=true], .v-picture-wait, .skeleton, .loading";
  const SCREENS = [".hatch", ".stage", ".founder-confirm", ".sheet", ".fam-modal"];
  let n = 0;
  const tick = () => {
    const f = { t: performance.now() - S.t0 };
    f.screens = SCREENS.filter((s) => [...document.querySelectorAll(s)].some(shown));
    const name = document.querySelector(".who-title b");
    f.name = name && shown(name) ? name.textContent.trim() : null;
    f.busy = [...document.querySelectorAll(BUSY)].filter(shown).map((el) => desc(el) + " " + (el.textContent || "").trim().slice(0, 40));
    f.over = [...document.querySelectorAll(OVER)].filter(shown).map((el) => ({ id: idOf(el), d: desc(el), r: rect(el.getBoundingClientRect()) }));
    // the room's box (F7, T16): its scene drawn ("ready"), the room's own picture standing over it until then ("wait"),
    // or nothing at all, the flat box colour ("blank")
    const scene = document.querySelector(".room-scene");
    if (scene && shown(scene))
      f.room = scene.getAttribute("data-ready") ? "ready" : shown(document.querySelector(".room-wait")) ? "wait" : "blank";
    if (n++ % 6 === 0) {
      const name = skipName();
      const parts = visibleText().map((p) => (name ? { s: p.s.split(name).join(" "), el: p.el } : p));
      const text = parts.map((p) => p.s).join(" ");
      f.cjk = (text.replace(KEPT_ZH, "").match(/[\\u3400-\\u9fff]/g) || []).length;
      if (f.cjk)
        f.cjkWhere = parts
          .filter((p) => /[\\u3400-\\u9fff]/.test(p.s.replace(KEPT_ZH, "")))
          .slice(0, 4)
          .map((p) => desc(p.el) + " " + p.s.trim().slice(0, 30));
      f.latin = (text.match(/[A-Za-z]{4,}/g) || []).slice(0, 400).filter((w) => !/^(Lingxi|OKB|Layer|Rabby|TapeOut|Test|Founder|BEM|FAB|http|https|localhost|html)$/i.test(w)).slice(0, 40);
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
  over: Array<{ id?: number; d: string; r: { x: number; y: number; w: number; h: number } | null }>;
  cjk?: number;
  /** where the other-language characters were drawn, named for the flag */
  cjkWhere?: string[];
  latin?: string[];
  /** the room's box: drawn, its picture waiting over it, or blank (F7) */
  room?: "ready" | "wait" | "blank";
}
interface Probe {
  frames: ProbeFrame[];
  /** inert: every box it moved draws nothing, or lies under a sheet or dialog (HB5-6) */
  shifts: Array<{ t: number; v: number; input: boolean; src: unknown[]; inert?: boolean }>;
  presses: Array<{
    t: number;
    x: number;
    y: number;
    what: string;
    r: { x: number; y: number; w: number; h: number } | null;
    /** the pop-ups the pressed element sits inside (their probe numbers) */
    within?: number[];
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
  // the room's box shown with nothing drawn in it (F7's flat green box): never, not for one frame
  for (const f of p.frames)
    if (f.room === "blank") flags.push({ at: f.t, kind: "blank", what: "the room's box drawn empty" });
  // the room's picture standing in for the scene, the pet not in it, longer than a placeholder may (F7's room without
  // its pet): from the first such frame to the first frame drawn
  let waitFrom: number | null = null;
  let waitSaid = false;
  for (const f of p.frames) {
    if (f.room === "wait") {
      waitFrom ??= f.t;
      if (!waitSaid && f.t - waitFrom > PLACEHOLDER_MS) {
        const end = p.frames.find((g) => g.t > f.t && g.room !== "wait")?.t;
        flags.push({
          at: waitFrom,
          kind: "half-drawn",
          what: `the room's picture without the scene for ${end ? Math.round(end - waitFrom) : "the rest of the"} ms`,
        });
        waitSaid = true;
      }
    } else {
      waitFrom = null;
      waitSaid = false;
    }
  }
  // a jump in layout not caused by the player's own input in the last 500 ms
  for (const s of p.shifts)
    if (!s.input && !s.inert && s.v >= 0.001)
      flags.push({ at: s.t, kind: "layout-shift", what: `${s.v.toFixed(4)} ${JSON.stringify(s.src).slice(0, 300)}` });
  // the wrong language
  for (const f of p.frames) {
    if (f.cjk === undefined) continue;
    if (o.lang === "en" && f.cjk > 0)
      flags.push({ at: f.t, kind: "language", what: `${f.cjk} Chinese characters: ${(f.cjkWhere ?? []).join(" | ")}` });
    if (o.lang === "zh" && (f.latin?.length ?? 0) > 3)
      flags.push({ at: f.t, kind: "language", what: `English words: ${f.latin!.slice(0, 8).join(" ")}` });
  }
  // a pop-up covering what the player just pressed. A sheet or dialog that first shows after the press is the press's
  // own answer (a tab opens its sheet over the tab bar): only a toast or notice, or a dialog already up before the
  // press, counts as covering it
  const firstSeen = new Map<number, number>();
  for (const f of p.frames)
    for (const o of f.over) if (o.id !== undefined && !firstSeen.has(o.id)) firstSeen.set(o.id, f.t);
  const answers = (o: ProbeFrame["over"][number], at: number) =>
    o.id !== undefined && !/toast|notice|lane-note/.test(o.d) && (firstSeen.get(o.id) ?? 0) >= at - 20;
  for (const press of p.presses) {
    if (!press.r) continue;
    for (const f of p.frames) {
      if (f.t < press.t + 50 || f.t > press.t + COVER_MS) continue;
      const hit = f.over.find(
        (o) =>
          o.r &&
          !o.d.includes("fam-modal") &&
          // a pop-up the pressed element sits inside is where the press happened, not something drawn over it
          !(o.id !== undefined && press.within?.includes(o.id)) &&
          // a press inside a pop-up: a pop-up already up before it lies beneath that pop-up, not over the press (HB4-1:
          // the Pet sheet under the founder confirm was counted as covering the confirm's own button)
          !(press.within?.length && o.id !== undefined && (firstSeen.get(o.id) ?? Infinity) < press.t) &&
          !answers(o, press.t) &&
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

  private armed = false;

  async start(): Promise<void> {
    this.probe0 = Date.now();
    if (this.o.acrossReloads) {
      // every page opened while the moment runs carries the probe from its first frame, on the moment's clock; an init
      // script cannot be taken off a page, so it acts only while the moment's start is in sessionStorage
      if (!this.armed) {
        await this.page.addInitScript(`try { if (sessionStorage.getItem("__momentEpoch")) ${PROBE}; } catch (e) {}`);
        this.armed = true;
      }
      await this.page.evaluate(
        `sessionStorage.setItem("__momentEpoch", "${this.probe0}"); sessionStorage.removeItem("__momentPrev");`,
      );
    }
    const skip = JSON.stringify(this.o.name ?? "");
    await this.page.evaluate(
      `window.__momentSkip = ${skip}; try { sessionStorage.setItem("__momentSkip", ${skip}); } catch (e) {} delete window.__moment; ${PROBE}`,
    );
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
    if (this.slow) {
      await this.cdp.send("Network.enable");
      await this.cdp.send("Network.emulateNetworkConditions", FAST_3G);
      await this.cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    }
    await this.cdp.send("Page.startScreencast", { format: "jpeg", quality: 80, everyNthFrame: 1 });
  }

  private get slow(): boolean {
    return this.o.slow ?? process.env.LINGXI_FRAMES_SLOW === "1";
  }

  async stop(): Promise<Moment> {
    await this.cdp?.send("Page.stopScreencast").catch(() => {});
    if (this.slow) {
      // the journey goes on at its own speed; a session already gone has taken its throttling with it
      await this.cdp?.send("Emulation.setCPUThrottlingRate", { rate: 1 }).catch(() => {});
      await this.cdp?.send("Network.emulateNetworkConditions", NO_THROTTLE).catch(() => {});
    }
    await this.cdp?.detach().catch(() => {});
    this.cdp = null;
    const probe = (await this.page
      .evaluate(
        `(() => {
          const now = window.__moment;
          let prev = null;
          try { prev = JSON.parse(sessionStorage.getItem("__momentPrev") || "null"); } catch (e) {}
          try { sessionStorage.removeItem("__momentEpoch"); sessionStorage.removeItem("__momentPrev"); } catch (e) {}
          if (!prev) return now;
          return { frames: prev.frames.concat(now ? now.frames : []), shifts: prev.shifts.concat(now ? now.shifts : []),
            presses: prev.presses.concat(now ? now.presses : []) };
        })()`,
      )
      .catch(() => null)) as Probe | null;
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
    const events = (
      (probe as unknown as { events?: Array<{ name: string; dur: number; what: string; work?: number }> })?.events ?? []
    )
      .filter((e) => e.name === "click" || e.name === "pointerdown" || e.name === "keydown")
      .map((e) => ({ what: e.what, name: e.name, ms: e.dur, work: e.work ?? 0 }));
    const ticks = (probe?.frames ?? []).map((f) => f.t);
    const steps = ticks
      .slice(1)
      .map((t, i) => t - ticks[i]!)
      .sort((a, b) => a - b);
    const frameMs = steps.length ? steps[Math.floor(steps.length / 2)]! : undefined;
    const out: Moment = {
      name: this.name,
      pressPaint: events,
      frameMs,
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
