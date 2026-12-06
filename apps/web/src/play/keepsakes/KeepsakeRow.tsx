/**
 * The Pet page's "成长纪念" row (plan 47 A5, "How a player meets it" 1): the pet's three days, 满月, 百日 and 周岁, each
 * day's free party by its age on this device, for every pet in every build. Where the deployment has the keepsakes, the
 * row with them (KeepsakeChain.tsx) takes its place, its code fetched only then: in a build without them it is no code.
 */
import { Suspense, lazy } from "react";
import { MILESTONES } from "@lingxi/world";
import type { Pet } from "@lingxi/game";
import { useLang } from "../../i18n";
import { now } from "../../game/gameClock";
import { useWorld } from "../../game/world";
import { KEEPSAKES_BUILT, keepsakesOn } from "../../game/passesHere";
import { freeLine } from "./freeDays";
import "./keepsakes.css";
import { zhText } from "../../i18n/spaced";

const KeepsakeChainRow = KEEPSAKES_BUILT
  ? lazy(() => import("./KeepsakeChain").then((m) => ({ default: m.KeepsakeChainRow })))
  : null;

function FreeRow({ pet }: { pet: Pet }) {
  const lang = useLang((s) => s.lang) === "zh" ? "zh" : "en";
  const flags = useWorld((s) => s.world.flags);
  const at = now();
  return (
    <section className="chainpanel ks-row" aria-labelledby="ks-row-h">
      <p className="label" id="ks-row-h">
        {lang === "zh" ? "成长纪念" : "Growing-up days"}
      </p>
      <ul className="ks-days">
        {MILESTONES.map((m) => (
          <li key={m.day} className="ks-day">
            <span className="ks-day-name">
              <b lang="zh-CN">{m.name.zh}</b>
              <span className="small">{lang === "zh" ? zhText`第 ${m.day} 天` : m.name.en}</span>
            </span>
            <span className="small ks-free">{freeLine(m, pet.bornAt, flags ?? [], at, lang)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function KeepsakeRow({ pet }: { pet: Pet }) {
  if (KeepsakeChainRow && keepsakesOn())
    return (
      <Suspense fallback={<FreeRow pet={pet} />}>
        <KeepsakeChainRow pet={pet} />
      </Suspense>
    );
  return <FreeRow pet={pet} />;
}
