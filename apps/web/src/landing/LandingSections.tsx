/**
 * The landing's sections that cover the rest of the game: the overview of everything in it (each tile a link to its
 * section), outfits and the studio, where it can be played, what is free and what is never for sale, and the footer's
 * three groups of links. Words from copy.ts; the dressed pets are drawn by the game's own art, loaded as they come near.
 */
import { type ReactNode, Suspense, lazy, useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "../play/icons";
import { SiteFoot } from "../SiteFoot";
import { COPY } from "./copy";
import { foundersOnSite } from "../game/foundersHere";

type Lang = "en" | "zh";

const DressedStrip = lazy(() => import("./LandingScenes").then((m) => ({ default: m.DressedStrip })));

/**
 * P3: a demo's place, held at its size, mounting the demo only once it comes within 200 px of view (or at once
 * without IntersectionObserver), so the first screen loads none of the game and nothing below moves when it arrives.
 */
export function Near({
  kind,
  children,
}: {
  kind: "mind" | "teach" | "spar" | "grow" | "friends" | "dress";
  children: ReactNode;
}) {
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

/** Two short cards, a title and a line each (the friends' and the spars' and the studio's). */
export function Cards({ items }: { items: readonly (readonly [string, string])[] }) {
  return (
    <ul className="l-cards">
      {items.map(([h, d]) => (
        <li key={h}>
          <b>{h}</b>
          <span>{d}</span>
        </li>
      ))}
    </ul>
  );
}

/** Everything in the game at a glance, each tile a link to the section that shows it. */
export function Tour({ lang }: { lang: Lang }) {
  const c = COPY[lang];
  return (
    <section id="tour" className="l-sec" aria-labelledby="tour-h">
      <p className="l-label">{c.tourLabel}</p>
      <h2 id="tour-h">{c.tourH}</h2>
      <ul className="tour">
        {c.tour.map(([icon, to, h, d]) => (
          <li key={to}>
            <a className="tour-tile" href={`#${to}`}>
              <span className="tour-icon">
                <Icon name={icon as IconName} size={24} />
              </span>
              <b>{h}</b>
              <span>{d}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Outfits: pets wearing whole sets, drawn by the game's art, beside the words. */
export function StyleSection({ lang }: { lang: Lang }) {
  const c = COPY[lang];
  return (
    <section id="style" className="l-sec l-split" aria-labelledby="style-h">
      <div className="l-text">
        <p className="l-label">{c.styleLabel}</p>
        <h2 id="style-h">{c.styleH}</h2>
        <p className="l-p">{c.styleP}</p>
        <Cards items={c.styleCards} />
      </div>
      <div className="l-window">
        <div className="cardbar" aria-hidden="true">
          <i />
          <i />
          <i />
          wardrobe
        </div>
        <Near kind="dress">
          <DressedStrip />
        </Near>
      </div>
    </section>
  );
}

/** Where it can be played: four doors, each a link. */
export function AnywhereSection({ lang }: { lang: Lang }) {
  const c = COPY[lang];
  return (
    <section id="anywhere" className="l-sec" aria-labelledby="anywhere-h">
      <p className="l-label">{c.anyLabel}</p>
      <h2 id="anywhere-h">{c.anyH}</h2>
      <p className="l-p">{c.anyP}</p>
      <ul className="doors">
        {c.anyCards.map(([href, h, d]) => {
          const away = href.startsWith("https://");
          return (
            <li key={href}>
              <a className="door" href={href} {...(away ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                <b>
                  {h}
                  <span className="door-go" aria-hidden="true">
                    {away ? "↗" : "→"}
                  </span>
                </b>
                <span>{d}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** What is free, what can be bought, and where its fees go. */
export function FairSection({ lang }: { lang: Lang }) {
  const c = COPY[lang];
  return (
    <section id="fair" className="l-sec l-fair" aria-labelledby="fair-h">
      <p className="l-label">{c.fairLabel}</p>
      <h2 id="fair-h">{c.fairH}</h2>
      <ul className="fair">
        {c.fairCards.map(([h, d]) => (
          <li key={h}>
            <b>{h}</b>
            <span>{d}</span>
          </li>
        ))}
      </ul>
      {foundersOnSite() && (
        <a className="l-founder" href="founders.html">
          <span className="l-founder-egg" aria-hidden="true" />
          <span>
            <b>{lang === "zh" ? "创始蛋 · 创始者名录" : "Founder eggs · the founders' wall"}</b>
            <span>
              {lang === "zh"
                ? "给最早支持者的一批编号蛋：用它的宠物一辈子穿着晨曦配色，只是样子，不加能力。看看每一只创始宠物。"
                : "A numbered run of eggs for the first supporters: the pet one makes wears dawn colours for life, a look and never power. See every founder."}
            </span>
          </span>
          <span className="door-go" aria-hidden="true">
            →
          </span>
        </a>
      )}
    </section>
  );
}

/** The links every visitor may want after the page: playing, checking, building; then privacy, terms and contact. */
export function LandingFoot({ lang }: { lang: Lang }) {
  const c = COPY[lang];
  const groups: readonly (readonly [string, readonly (readonly [string, string])[]])[] = [
    [
      c.footPlay,
      [
        [c.cta, "play.html"],
        [c.telegram, "https://t.me/LingxiPetBot/Play"],
        [c.deweb, "https://1-2-419.tapekit.org/"],
        [c.handheld, "handheld.html"],
      ],
    ],
    [
      c.footCheck,
      [
        [c.proofPage, "verify.html#1"],
        [c.numbers, "numbers.html"],
        [c.tree, "tree.html"],
        // anyone can read what runs, on chain and in the repo (A60)
        [c.contracts, "verify.html#contracts"],
      ],
    ],
    [
      c.footBuild,
      [
        [c.circuits, "circuits.html"],
        [c.agents, "agents.html"],
        [c.source, "https://github.com/Pratiikpy/lingxi"],
      ],
    ],
  ];
  return (
    <footer className="l-foot">
      <div className="l-foot-in">
        <div className="l-foot-brand">
          <b>
            Lingxi <small>灵犀</small>
          </b>
          <p>{c.foot}</p>
        </div>
        {groups.map(([h, links]) => (
          <nav key={h} className="l-foot-group" aria-label={h}>
            <p className="l-foot-h">{h}</p>
            <ul>
              {links.map(([label, href]) => (
                <li key={href}>
                  <a
                    className="l-foot-link"
                    href={href}
                    {...(href.startsWith("https://") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  >
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="l-foot-base">
        <SiteFoot lang={lang} />
      </div>
    </footer>
  );
}
