/**
 * The Lingxi landing page. Every section shows the real thing: real sprites,
 * the pet's real compiled circuit, real Pet School lessons, real rooms and real
 * measured numbers, and the spar is the real engine. In order: hero, everything in it, growth, mind, teaching, world
 * and residents, friends, spars and seasons, outfits, where to play, what is free, proof, the TapeOut community, start,
 * footer.
 */

import { OnChainNote } from "../OnChainNote";
import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { useReducedMotion } from "motion/react";
import { STARTERS, compileProgram, gateCount } from "@lingxi/brain";
import { CHARACTERS } from "@lingxi/world";
import { useLandingLang } from "./landingLang";
import { usePageMeta } from "../i18n/pageMeta";
import { type HeroPhase, PHASES, phaseNow } from "./heroPhase";
import { hardwareWebGl } from "./heroArt";
import { COPY } from "./copy";
import { API_BASE } from "../game/apiBase";
import { LINGXI_SITE } from "@lingxi/chain/site";
import { AnywhereSection, Cards, FairSection, LandingFoot, Near, StyleSection, Tour } from "./LandingSections";
import "../play/controls.css";
import "./landing.css";
import { zhText } from "../i18n/spaced";

/** The sections the header links, in the order of its words (copy.ts, nav). */
const NAV = ["grow", "mind", "teach", "world", "friends", "proof"] as const;

/** The open pages beside the proof page, by their words in copy.ts. */
const MORE = [
  ["tree", "tree.html"],
  ["numbers", "numbers.html"],
  ["circuits", "circuits.html"],
  ["agents", "agents.html"],
] as const;

const ROOMS = [
  ["65_forest-hut/backgrounds/room65a.png", "home", "家"],
  ["53_blooming-tree/backgrounds/playtest-a.png", "the blooming tree", "开花的树"],
  ["69_lotus-pool/backgrounds/room69.png", "lotus pool", "莲池"],
  ["76_fungus-garden/backgrounds/room76.png", "mushroom garden", "蘑菇园"],
  ["13_giftshop/backgrounds/original.png", "gift shop", "礼品店"],
  ["90_scenic-view/backgrounds/room90.png", "the window", "窗边"],
] as const;

/** The residents, with their own portraits and roles. */
function Residents() {
  const { lang } = useLandingLang();
  const who = CHARACTERS.filter((c) => ["wick", "praline", "twain", "jab", "why", "yonder"].includes(c.id));
  return (
    <ul className="residents">
      {who.map((c) => (
        <li key={c.id}>
          <img className="pixel" src={`art/npcs/${c.stand}`} alt="" loading="lazy" />
          <b style={{ background: c.color }}>{c.name[lang]}</b>
          <span>{c.role[lang]}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * P3: the hero's living scene (PIXI) loads after the first paint; it lies over the header, so nothing moves when it does.
 * A device whose WebGL is software only gets the same landscape as a still instead (heroArt.ts), and never loads PIXI.
 */
const HeroScene = lazy(() => import("./HeroScene").then((m) => ({ default: m.HeroScene })));
const HeroStill = lazy(() => import("./HeroStill").then((m) => ({ default: m.HeroStill })));
const MindDemo = lazy(() => import("./LandingDemos").then((m) => ({ default: m.MindDemo })));
const TeachDemo = lazy(() => import("./LandingDemos").then((m) => ({ default: m.TeachDemo })));
const SparDemo = lazy(() => import("./LandingDemos").then((m) => ({ default: m.SparDemo })));
const GrowStrip = lazy(() => import("./LandingScenes").then((m) => ({ default: m.GrowStrip })));
const FriendsScene = lazy(() => import("./LandingScenes").then((m) => ({ default: m.FriendsScene })));

export function LandingApp() {
  const { lang, toggle } = useLandingLang();
  const reduce = useReducedMotion() ?? false;
  const c = COPY[lang];
  const [phase, setPhase] = useState<HeroPhase>(phaseNow);
  // asked once: whether the hero can be the living scene (the prerender, which has no canvas, draws it as living, so
  // the page it writes is the one most visitors get)
  const [living] = useState(() => typeof document === "undefined" || hardwareWebGl());
  const gates = useMemo(() => gateCount(compileProgram(STARTERS.gentle)), []);
  // the page's language, title and description, in the reader's language (A111)
  usePageMeta("index");
  return (
    <>
      <header className="l-hero">
        <Suspense fallback={null}>
          {living ? <HeroScene reduceMotion={reduce} phase={phase} /> : <HeroStill phase={phase} />}
        </Suspense>
        <nav className="l-nav">
          <a className="l-brand" href="#top" id="top">
            <span>Lingxi</span>
            <small>灵犀</small>
          </a>
          <div className="l-links">
            {NAV.map((to, i) => (
              <a key={to} href={`#${to}`}>
                {c.nav[i]}
              </a>
            ))}
          </div>
          <div className="l-right">
            <button type="button" className="round-btn" onClick={toggle} lang={lang === "zh" ? "en" : "zh-CN"}>
              {lang === "zh" ? "EN" : "中文"}
            </button>
            <a className="l-cta small-cta" href="play.html">
              {c.cta}
            </a>
          </div>
        </nav>
        <div className="l-copy">
          <span className="l-kicker" lang="zh-CN">
            心有灵犀一点通
          </span>
          <h1>{c.h1}</h1>
          <p>{c.lede}</p>
          <div className="l-actions">
            <a className="l-cta" href="play.html">
              {c.cta}
            </a>
            <a className="l-quiet" href="#mind">
              {c.quiet}
            </a>
          </div>
          <HeroNow lang={lang} />
          {/* the hint invites taps on the living scene (the still has nothing to tap); under the buttons, where the pet
              never stands, so it covers none of the ground (Prateek, 2026-11-29) */}
          {living && <p className="l-hint">{c.hint}</p>}
        </div>
        {/* R28: after the headline in the page, so it is reached after it; on a phone it sits in its own row under the
            buttons, clear of the pet (landing.css) */}
        <div className="l-phase" role="radiogroup" aria-label={lang === "zh" ? "时间" : "Time of day"}>
          {PHASES.map((p) => (
            <button key={p} type="button" role="radio" aria-checked={phase === p} onClick={() => setPhase(p)}>
              {lang === "zh"
                ? { day: "白天", evening: "黄昏", night: "夜晚" }[p]
                : { day: "Day", evening: "Dusk", night: "Night" }[p]}
            </button>
          ))}
        </div>
      </header>

      <main className="l-main">
        <Tour lang={lang} />

        <section id="grow" className="l-sec" aria-labelledby="grow-h">
          <p className="l-label">{c.growLabel}</p>
          <h2 id="grow-h">{c.growH}</h2>
          <p className="l-p">{c.growP}</p>
          <Near kind="grow">
            <GrowStrip />
          </Near>
        </section>

        <section id="mind" className="l-sec l-split" aria-labelledby="mind-h">
          <div className="l-text">
            <p className="l-label">{c.mindLabel}</p>
            <h2 id="mind-h">{c.mindH}</h2>
            <p className="l-p">{c.mindP}</p>
            <ul className="l-facts">
              <li>
                <b>{gates}</b> {c.facts[0]}
              </li>
              <li>
                <b>8</b> {c.facts[1]}
              </li>
              <li>
                <b>65,536</b> {c.facts[2]}
              </li>
            </ul>
            <VillageLine lang={lang} />
          </div>
          <div className="l-window">
            <div className="cardbar" aria-hidden="true">
              <i />
              <i />
              <i />
              mochi.mind
            </div>
            <Near kind="mind">
              <MindDemo reduce={reduce} />
            </Near>
          </div>
        </section>

        <section id="teach" className="l-sec l-split l-flip" aria-labelledby="teach-h">
          <div className="l-text">
            <p className="l-label">{c.teachLabel}</p>
            <h2 id="teach-h">{c.teachH}</h2>
            <p className="l-p">{c.teachP}</p>
          </div>
          <div className="l-window">
            <div className="cardbar" aria-hidden="true">
              <i />
              <i />
              <i />
              pet-school.txt
            </div>
            <Near kind="teach">
              <TeachDemo reduce={reduce} />
            </Near>
          </div>
        </section>

        <section id="world" className="l-sec" aria-labelledby="world-h">
          <p className="l-label">{c.worldLabel}</p>
          <h2 id="world-h">{c.worldH}</h2>
          <p className="l-p">{c.worldP}</p>
          <ul className="l-facts l-facts-row">
            {c.worldFacts.map(([n, d]) => (
              <li key={d}>
                <b>{n}</b> {d}
              </li>
            ))}
          </ul>
          <ul className="rooms">
            {ROOMS.map(([src, en, zh]) => (
              <li key={src}>
                <img className="pixel" src={`art/rooms/${src}`} alt="" width={128} height={128} loading="lazy" />
                <span>{lang === "zh" ? zh : en}</span>
              </li>
            ))}
          </ul>
          <p className="l-label l-sub">{c.residents}</p>
          <Residents />
        </section>

        <section id="friends" className="l-sec l-split" aria-labelledby="friends-h">
          <div className="l-text">
            <p className="l-label">{c.friendsLabel}</p>
            <h2 id="friends-h">{c.friendsH}</h2>
            <p className="l-p">{c.friendsP}</p>
            <Cards items={c.friendsCards} />
          </div>
          <Near kind="friends">
            <FriendsScene reduce={reduce} />
          </Near>
        </section>

        <section id="spars" className="l-sec l-split l-flip" aria-labelledby="spars-h">
          <div className="l-text">
            <p className="l-label">{c.sparLabel}</p>
            <h2 id="spars-h">{c.sparH}</h2>
            <p className="l-p">{c.sparP}</p>
            <p className="l-coach">{c.sparCoach}</p>
            <Cards items={c.sparCards} />
          </div>
          <div className="l-window">
            <div className="cardbar" aria-hidden="true">
              <i />
              <i />
              <i />
              spar.replay
            </div>
            <Near kind="spar">
              <SparDemo reduce={reduce} />
            </Near>
          </div>
        </section>

        <StyleSection lang={lang} />
        <AnywhereSection lang={lang} />
        <FairSection lang={lang} />

        <section id="proof" className="l-sec l-proof" aria-labelledby="proof-h">
          <p className="l-label">{c.proofLabel}</p>
          <h2 id="proof-h">{c.proofH}</h2>
          <p className="l-p">{c.proofP}</p>
          <ol className="proof-steps">
            {c.proofSteps.map((s, i) => (
              <li key={i}>
                <b>{s[0]}</b>
                <span>{s[1]}</span>
              </li>
            ))}
          </ol>
          <div className="l-more">
            <a className="l-cta ghost" href="verify.html#1">
              {c.proofCta}
            </a>
            <p>
              <span>{c.proofMore}</span>
              {MORE.map(([key, href]) => (
                <a key={href} href={href}>
                  {c[key]}
                </a>
              ))}
            </p>
          </div>
        </section>

        <section id="holders" className="l-sec l-holders" aria-labelledby="holders-h">
          <p className="l-label">{c.holdLabel}</p>
          <h2 id="holders-h">{c.holdH}</h2>
          <p className="l-p">{c.holdP}</p>
          <ul className="l-perks">
            {c.holdPerks.map((x) => (
              <li key={x[0]}>
                <b>{x[0]}</b>
                <span>{x[1]}</span>
              </li>
            ))}
          </ul>
          <a className="l-cta ghost" href="play.html">
            {c.holdCta}
          </a>
          <p className="l-label l-sub">{c.laneH}</p>
          <p className="l-p">{c.laneP}</p>
        </section>

        <section id="start" className="l-sec l-start" aria-labelledby="start-h">
          <h2 id="start-h">{c.startH}</h2>
          <p className="l-p">{c.startP}</p>
          <a className="l-cta" href="play.html">
            {c.cta}
          </a>
        </section>
      </main>

      <section className="l-note">
        <OnChainNote lang={lang} />
      </section>
      <LandingFoot lang={lang} />
    </>
  );
}

/** This week on the village green, as the live board reads it: proposals, votes and the phase. */
interface VillageWeek {
  proposals: number;
  votes: number;
  phase: string;
}

/** One read of the board for the whole page: the hero and the mind section share it. */
let weekRead: Promise<VillageWeek | null> | null = null;
function readWeek(): Promise<VillageWeek | null> {
  weekRead ??= fetch(`${API_BASE || LINGXI_SITE}/api/village`, {
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((v: { phase: string; proposals: { votes: number }[] } | null) =>
      v && Array.isArray(v.proposals)
        ? { proposals: v.proposals.length, votes: v.proposals.reduce((a, p) => a + p.votes, 0), phase: v.phase }
        : null,
    )
    // a board that cannot be read leaves the lines without numbers
    .catch(() => null);
  return weekRead;
}

function useVillageWeek(): VillageWeek | null {
  const [week, setWeek] = useState<VillageWeek | null>(null);
  useEffect(() => {
    let live = true;
    void readWeek().then((w) => live && setWeek(w));
    return () => {
      live = false;
    };
  }, []);
  return week;
}

/** "3 proposals, 9 votes" in the reader's language. */
function weekCount(week: VillageWeek, zh: boolean): string {
  return zh
    ? zhText`${week.proposals} 条提议，${week.votes} 票`
    : `${week.proposals} proposal${week.proposals === 1 ? "" : "s"}, ${week.votes} vote${week.votes === 1 ? "" : "s"}`;
}

/**
 * B3: the first screen says what is happening in Lingxi now, not only what it is: the village pet the whole town is
 * teaching this week (its count read from the live board once the page is open) and the miner's lamp. Both lines are in
 * the page the build writes, so they read before any script; the count joins the first when the board answers.
 */
export function HeroNow({ lang, week }: { lang: "en" | "zh"; week?: VillageWeek | null }) {
  const read = useVillageWeek();
  const w = week === undefined ? read : week;
  const zh = lang === "zh";
  return (
    <ul className="l-now" aria-label={zh ? "现在的灵犀" : "Lingxi now"}>
      <li>
        <a href="play.html">
          <span>
            <i className="l-now-dot" aria-hidden="true" />
            {COPY[lang].nowVillage}
          </span>
          {w && <b>{weekCount(w, zh)}</b>}
        </a>
      </li>
      <li>
        <a href="#holders">
          <span>
            <i className="l-now-lamp" aria-hidden="true" />
            {COPY[lang].nowLamp}
          </span>
        </a>
      </li>
    </ul>
  );
}

/**
 * Row V: this week on the village green, read from the live board once the page is open; its place is held so nothing
 * below moves when it arrives, and it stays empty if the board cannot be read.
 */
function VillageLine({ lang }: { lang: "en" | "zh" }) {
  const week = useVillageWeek();
  const zh = lang === "zh";
  return (
    <p className="l-village" aria-live="polite">
      {week &&
        (zh
          ? zhText`本周全镇一起在教村宠小苗：${weekCount(week, true)}。`
          : `This week the whole town is teaching Sprout, the village pet: ${weekCount(week, false)}.`)}
      {week && " "}
      {week && <a href="play.html">{zh ? "去村子绿地出一份力" : "Have your say on the green"}</a>}
    </p>
  );
}
