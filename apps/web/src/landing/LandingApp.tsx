/**
 * The Lingxi landing page. Every section shows the real thing: real sprites,
 * the pet's real compiled circuit, real Pet School lessons, real rooms and real
 * measured numbers, and the spar is the real engine. In order: hero, everything in it, growth, mind, teaching, world
 * and residents, friends, spars and seasons, outfits, where to play, what is free, proof, the TapeOut community, start,
 * footer.
 */

import { OnChainNote } from "../OnChainNote";
import { type ReactNode, Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { STARTERS, compileProgram, gateCount } from "@lingxi/brain";
import { CHARACTERS } from "@lingxi/world";
import { useLandingLang } from "./landingLang";
import { usePageMeta } from "../i18n/pageMeta";
import { type HeroPhase, PHASES, phaseNow } from "./heroPhase";
import { hardwareWebGl } from "./heroArt";
import { COPY } from "./copy";
import { AnywhereSection, Cards, FairSection, LandingFoot, StyleSection, Tour } from "./LandingSections";
import "../play/play.css";
import "./landing.css";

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

/**
 * P3: a demo's place, held at its size, mounting the demo only once it comes within 200 px of view (or at once
 * without IntersectionObserver), so the first screen loads none of the game and nothing below moves when it arrives.
 */
function Near({ kind, children }: { kind: "mind" | "teach" | "spar" | "grow" | "friends"; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return void setNear(true);
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setNear(true), {
      rootMargin: "200px 0px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={`demo-slot demo-${kind}`}>
      {near && <Suspense fallback={null}>{children}</Suspense>}
    </div>
  );
}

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
            <button type="button" className="round-btn" onClick={toggle}>
              {lang === "zh" ? "EN" : "中文"}
            </button>
            <a className="l-cta small-cta" href="play.html">
              {c.cta}
            </a>
          </div>
        </nav>
        <div className="l-copy">
          <span className="l-kicker">心有灵犀一点通</span>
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
        {/* the hint invites taps on the living scene; the still has nothing to tap */}
        {living && <p className="l-hint">{c.hint}</p>}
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
