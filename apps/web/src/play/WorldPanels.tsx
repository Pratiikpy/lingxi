/** The map, the bag (food, drinks, materials, workbench, shop) and the quest list. */

import { BUILDER_PET, type BuilderId, builderIn } from "@lingxi/game";
import { rowAct } from "./rowAct";
import { CuteState } from "./CuteState";
import { MakePatterns } from "./MakePatterns";
import { play } from "../game/sound";
import { FRESH_START_TEA, useSkillsUi } from "./Skills";
import { useMemo, useState } from "react";
import { stageOf } from "@lingxi/game";
import {
  BOX_TABLES,
  CORNER_SHOP,
  HOME,
  ITEM,
  PIECE_PRICES,
  QUESTS,
  RECIPES,
  ROOMS,
  STORY,
  type Buff,
  type Recipe,
  craftBlocker,
  has,
  knownTravelRecipes,
  neighbours,
  ownedPieces,
  questState,
  usedOf,
  MARKET_ROOM,
  happeningAt,
  villageEvening,
  marketPrice,
  happeningUsed,
} from "@lingxi/world";
import { WEARABLE } from "@lingxi/art";
import { useLang, useT, type Key } from "../i18n";
import { useChain } from "../game/chain";
import { useGame } from "../game/store";
import { useWorld } from "../game/world";
import { giverRoom, useQuestStatuses } from "../game/quests";
import "./world.css";
import { GardenPanel } from "./Garden";
import { now } from "../game/gameClock";
import { zhText } from "../i18n/spaced";

export function MapPanel({ onGone }: { onGone: () => void }) {
  const t = useT();
  const { lang } = useLang();
  const { world, move } = useWorld();
  const here = ROOMS[world.room]!;
  const [z, setZ] = useState(here.z);
  const near = useMemo(() => new Set(neighbours(world.room)), [world.room]);
  const levels = useMemo(
    () =>
      [
        ...new Set(
          Object.values(ROOMS)
            .filter((r) => world.visited.includes(r.index) || near.has(r.index))
            .map((r) => r.z),
        ),
      ].sort(),
    [world.visited, near],
  );
  const rooms = Object.values(ROOMS).filter((r) => r.z === z);
  const xs = rooms.map((r) => r.x);
  const ys = rooms.map((r) => r.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const cols = Math.max(...xs) - minX + 1;
  const rows = Math.max(...ys) - minY + 1;
  // rooms where someone has a quest to give ("!") or to take back ("✓")
  const st = useQuestStatuses();
  const marks = useMemo(() => {
    const out: Record<number, "!" | "✓"> = {};
    for (const q of STORY) {
      const s2 = st[q.id];
      if (s2 !== "available" && s2 !== "ready") continue;
      const room = q.giver.startsWith("lane:") ? BUILDER_PET[q.giver.slice(5) as BuilderId]?.room : giverRoom[q.giver];
      if (room === undefined) continue;
      if (s2 === "ready" || !out[room]) out[room] = s2 === "ready" ? "✓" : "!";
    }
    return out;
  }, [st]);
  return (
    <div className="map">
      {levels.length > 1 && (
        <div className="map-levels" role="tablist">
          {levels.map((l) => (
            <button
              key={l}
              type="button"
              role="tab"
              aria-selected={l === z}
              className={`val${l === z ? " on" : ""}`}
              onClick={() => setZ(l)}
            >
              {t(`map.level.${l}` as Key)}
              {/* a quest waits on this level: say so on its tab, so a mark on another floor is never missed */}
              {Object.entries(marks).some(
                ([room]) =>
                  ROOMS[Number(room)]?.z === l && (world.visited.includes(Number(room)) || near.has(Number(room))),
              ) && (
                <i className="map-quest inline" aria-label={lang === "zh" ? "这层有任务" : "a quest on this level"}>
                  !
                </i>
              )}
            </button>
          ))}
        </div>
      )}
      <div
        className="map-grid"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, auto)` }}
      >
        {rooms.map((r) => {
          const visited = world.visited.includes(r.index);
          const isHere = r.index === world.room;
          const canGo = near.has(r.index);
          const label = visited || canGo ? r.name[lang] : t("map.unknown");
          // a quest waiting there is said in the tile's own name (a mark's label inside a named tile was never read)
          const quest = marks[r.index] && (visited || canGo) ? marks[r.index] : null;
          const questSaid =
            quest === "✓"
              ? lang === "zh"
                ? "有任务可以交"
                : "a quest to hand in"
              : quest
                ? lang === "zh"
                  ? "有新任务"
                  : "a new quest"
                : null;
          const face = (
            <>
              {visited || canGo ? <img className="pixel" src={r.bgs.day} alt="" loading="lazy" /> : <span>?</span>}
              {isHere && <i className="dot" aria-hidden="true" />}
              {builderIn(r.index) && (visited || canGo) && (
                <i className="lane-mark" title={builderIn(r.index)!.name[lang]} aria-hidden="true" />
              )}
              {quest && (
                <i className={`map-quest${marks[r.index] === "✓" ? " ready" : ""}`} aria-hidden="true">
                  {marks[r.index]}
                </i>
              )}
            </>
          );
          const className = `tile${isHere ? " here" : ""}${canGo ? " near" : ""}${visited || canGo ? "" : " fog"}`;
          const place = { gridColumn: r.x - minX + 1, gridRow: r.y - minY + 1 };
          const name = [label, isHere ? t("map.here") : null, questSaid].filter(Boolean).join(" · ");
          // R75: only a room the pet can walk to is a button; the rest are pictures with their names, so the keyboard
          // reaches only what it can use and no control lies there that takes no tap
          return canGo ? (
            <button
              key={r.index}
              type="button"
              className={className}
              style={place}
              aria-label={name}
              onClick={() => {
                if (move(r.index)) onGone();
              }}
            >
              {face}
            </button>
          ) : (
            <span key={r.index} className={className} style={place} role="img" aria-label={name}>
              {face}
            </span>
          );
        })}
      </div>
      <div className="map-here">
        <b>{here.name[lang]}</b>
        <span>{here.desc[lang]}</span>
      </div>
      <p className="small">{t("map.cost")}</p>
    </div>
  );
}

/** One thing in the bag, as a row. */
type BagEntry = { item: NonNullable<(typeof ITEM)[number]>; n: number };

/**
 * A row of the bag: the thing, how many, how often it has been used, and the button that uses it. It is a component of
 * its own, made once (R37): made inside BagPanel's render it was a new kind of component every render, so React rebuilt
 * every row whenever the world changed (the game's clock, a coin), and the button a keyboard player had tabbed to was
 * thrown away with the focus on it.
 */
function BagRow({
  e,
  used,
  lang,
  action,
  onAct,
}: {
  e: BagEntry;
  used: number;
  lang: "en" | "zh";
  action?: string;
  onAct?: () => void;
}) {
  return (
    <li className="bag-item">
      <img className="pixel" src={e.item.art} alt="" width={40} height={40} />
      <div className="bag-text">
        <b>
          {e.item.name[lang]} <em>×{e.n}</em>
        </b>
        <span>{e.item.desc[lang]}</span>
        {e.item.limit !== undefined && (
          <span className="small">
            {lang === "zh" ? zhText`已用 ${used}/${e.item.limit}` : `Used ${used} of ${e.item.limit}`}
          </span>
        )}
      </div>
      {action && (
        <button type="button" className="btn" onClick={onAct} aria-label={rowAct(action, e.item.name[lang], lang)}>
          {action}
        </button>
      )}
    </li>
  );
}

/** The rooms that sell food: the Corner Shop and the Vending Machine (catalogue SHOPS), each with its cheapest food. */
export const FOOD_SHOPS = [13, 4] as const;

/** Where food is sold, for an empty food list (HB8-7): each place by name, with the price its cheapest food starts at. */
export function foodSoldText(lang: "en" | "zh"): string {
  const places = FOOD_SHOPS.map((r) => {
    const prices = (ROOMS[r]?.shop ?? [])
      .map((i) => ITEM[i])
      .filter((it) => it?.kind === "food" && it.price !== undefined)
      .map((it) => it!.price!);
    return { name: ROOMS[r]?.name[lang] ?? "", from: prices.length ? Math.min(...prices) : null };
  }).filter((p) => p.name && p.from !== null);
  if (lang === "zh")
    return zhText`吃的可以买：${places.map((p) => zhText`${p.name}（${p.from} 金币起）`).join("、")}。在地图上走过去就能买。`;
  const list = places.map((p) => `the ${p.name} (from ${p.from} coins)`);
  return `Food is sold at ${list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0]}. Walk there on the map to buy some.`;
}

export function BagPanel({ onFed, onMap }: { onFed: () => void; onMap?: () => void }) {
  const t = useT();
  const { lang } = useLang();
  const { world, use, craft, buy, openBox, buyPiece } = useWorld();
  const owned = ownedPieces(world);
  const room = ROOMS[world.room]!;
  const entries = Object.entries(world.bag)
    .map(([k, v]) => ({ item: ITEM[Number(k)], n: v }))
    .filter((e): e is { item: NonNullable<typeof e.item>; n: number } => !!e.item);
  const food = entries.filter((e) => e.item.kind === "food");
  const drinks = entries.filter(
    (e) =>
      e.item.kind === "drink" ||
      (e.item.kind === "box" && BOX_TABLES[e.item.index]) ||
      (e.item.kind === "treasure" && (e.item.use || e.item.buff)),
  );
  const tools = entries.filter((e) => e.item.kind === "tool");
  const stuff = entries.filter((e) => !food.includes(e) && !drinks.includes(e) && !tools.includes(e));
  // every recipe whose ingredients are in the bag, even if a tool, the place or the pet's energy still stands in the way
  const makeable = [...RECIPES, ...knownTravelRecipes(world)].filter((r) =>
    r.ins.every((x) => has(world, x.item, x.amount)),
  );
  const energy = useGame((s) => (s.pet ? Math.floor(s.pet.meters.energy / 60) : 0));
  const blockText = (r: Recipe): string | null => {
    const b = craftBlocker(world, r, energy);
    if (b === "tool")
      return lang === "zh" ? zhText`需要${ITEM[r.tool!]!.name.zh}` : `Needs a ${ITEM[r.tool!]!.name.en}`;
    if (b === "room")
      return lang === "zh"
        ? zhText`只能在${ROOMS[r.room!]?.name.zh ?? "那里"}做`
        : `Only at the ${ROOMS[r.room!]?.name.en ?? "right place"}`;
    if (b === "tired") return lang === "zh" ? "宠物太累了" : "Your pet is too tired";
    return null;
  };
  return (
    <div className="bag">
      <p className="coins">{t("bag.coins", { n: world.coins })}</p>
      <GardenPanel />
      <MarketStall />
      {room.shop.length > 0 && (
        <section>
          <p className="label">{t("bag.shop")}</p>
          <ul className="bag-list">
            {room.shop.map((i) => {
              const it = ITEM[i]!;
              return (
                <li key={i} className="bag-item">
                  <img className="pixel" src={it.art} alt="" width={40} height={40} />
                  <div className="bag-text">
                    <b>{it.name[lang]}</b>
                    <span>{it.desc[lang]}</span>
                  </div>
                  <button
                    type="button"
                    className="btn primary"
                    disabled={world.coins < (it.price ?? 0)}
                    onClick={() => buy(i)}
                    aria-label={rowAct(`${t("bag.buy")} · ${it.price}`, it.name[lang], lang)}
                  >
                    {t("bag.buy")} · {it.price}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section>
        <p className="label">{t("bag.food")}</p>
        {food.length ? (
          <ul className="bag-list">
            {food.map((e) => (
              <BagRow
                key={e.item.index}
                e={e}
                used={usedOf(world, e.item.index)}
                lang={lang}
                action={t("bag.feed")}
                onAct={() => (use(e.item.index), onFed())}
              />
            ))}
          </ul>
        ) : (
          <>
            <CuteState who={{ cat: "groom" }} text={t("bag.empty")} />
            {/* HB8-7: an empty food list says where food is sold, from what price, and opens the map to go there */}
            <p className="small bag-where">{foodSoldText(lang)}</p>
            {onMap && (
              <button type="button" className="btn small-btn bag-map" onClick={onMap}>
                {lang === "zh" ? "打开地图" : "Open the map"}
              </button>
            )}
          </>
        )}
      </section>
      {drinks.length > 0 && (
        <section>
          <p className="label">{t("bag.drinks")}</p>
          <ul className="bag-list">
            {drinks.map((e) =>
              e.item.index === FRESH_START_TEA ? (
                // the Fresh Start Tea returns skill points: it opens the skills screen to confirm (plan 4.4)
                <BagRow
                  key={e.item.index}
                  e={e}
                  used={usedOf(world, e.item.index)}
                  lang={lang}
                  action={lang === "zh" ? "重新选择技能" : "Choose skills again"}
                  onAct={() => (play("tap"), useSkillsUi.getState().show({ respec: true }))}
                />
              ) : (
                <BagRow
                  key={e.item.index}
                  e={e}
                  used={usedOf(world, e.item.index)}
                  lang={lang}
                  action={
                    e.item.kind === "box"
                      ? t("bag.open")
                      : e.item.buff && !e.item.use
                        ? lang === "zh"
                          ? "备好"
                          : "Ready it"
                        : t("bag.use")
                  }
                  onAct={() => (e.item.kind === "box" ? openBox(e.item.index) : (use(e.item.index), onFed()))}
                />
              ),
            )}
          </ul>
        </section>
      )}
      <WaitingBonuses buffs={world.buffs} lang={lang} />
      {tools.length > 0 && (
        <section>
          <p className="label">{lang === "zh" ? "工具" : "Tools"}</p>
          <ul className="bag-grid">
            {tools.map((e) => (
              <li key={e.item.index} title={e.item.desc[lang]}>
                <img className="pixel" src={e.item.art} alt="" width={40} height={40} />
                <span>{e.item.name[lang]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {stuff.length > 0 && (
        <section>
          <p className="label">{t("bag.materials")}</p>
          <ul className="bag-grid">
            {stuff.map((e) => (
              <li key={e.item.index} title={e.item.desc[lang]}>
                <img className="pixel" src={e.item.art} alt="" width={40} height={40} />
                <span>
                  {e.item.name[lang]} ×{e.n}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {world.room === CORNER_SHOP && (
        <section>
          <p className="label">{lang === "zh" ? "衣服" : "Outfits"}</p>
          <ul className="bag-list">
            {Object.entries(PIECE_PRICES).map(([id, price]) => (
              <li key={id} className="bag-item no-art">
                <div className="bag-text">
                  <b>{WEARABLE[id]!.name[lang]}</b>
                  <span>
                    {lang === "zh" ? "只是好看，不影响玩法。" : "Looks only; it never changes how your pet plays."}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn primary"
                  disabled={owned.includes(id) || world.coins < price}
                  onClick={() => buyPiece(id)}
                  aria-label={rowAct(
                    owned.includes(id) ? (lang === "zh" ? "已拥有" : "Owned") : `${t("bag.buy")} · ${price}`,
                    WEARABLE[id]!.name[lang],
                    lang,
                  )}
                >
                  {owned.includes(id) ? (lang === "zh" ? "已拥有" : "Owned") : `${t("bag.buy")} · ${price}`}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <MakePatterns />
      <section>
        <p className="label">{t("bag.workbench")}</p>
        {makeable.length ? (
          <ul className="bag-list">
            {makeable.map((r) => {
              const blocked = blockText(r);
              return (
                <li key={r.index} className={`bag-item${blocked ? " is-dim" : ""}`}>
                  <img className="pixel" src={ITEM[r.out]!.art} alt="" width={40} height={40} />
                  <div className="bag-text">
                    <b>
                      {r.name[lang]}
                      {r.outAmount > 1 && <em> ×{r.outAmount}</em>}
                    </b>
                    <span>{r.ins.map((x) => `${ITEM[x.item]!.name[lang]} ×${x.amount}`).join(" + ")}</span>
                    <span className="small craft-cost">
                      {[
                        r.tool !== undefined
                          ? lang === "zh"
                            ? zhText`工具：${ITEM[r.tool]!.name.zh}`
                            : `Tool: ${ITEM[r.tool]!.name.en}`
                          : null,
                        r.energy ? (lang === "zh" ? zhText`精神 −${r.energy}` : `Energy −${r.energy}`) : null,
                        r.xp ? (lang === "zh" ? zhText`经验 +${r.xp}` : `+${r.xp} XP`) : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    {blocked && <span className="small craft-block">{blocked}</span>}
                  </div>
                  <button
                    type="button"
                    className="btn primary"
                    disabled={!!blocked}
                    onClick={() => craft(r.index)}
                    aria-label={rowAct(t("bag.make"), r.name[lang], lang)}
                  >
                    {t("bag.make")}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="small">
            {lang === "zh"
              ? "收集更多材料，就能在这里做东西。"
              : "Collect more things on your walks to make something here."}
          </p>
        )}
      </section>
    </div>
  );
}

/** Bonuses waiting for the next look around or spar, so a readied jewel is never forgotten. */
function WaitingBonuses({ buffs, lang }: { buffs: Buff | undefined; lang: "en" | "zh" }) {
  const b = buffs ?? {};
  const lines = [
    b.forageExtra
      ? lang === "zh"
        ? zhText`下次四处找找多找到 ${b.forageExtra} 样`
        : `${b.forageExtra} more find${b.forageExtra > 1 ? "s" : ""} next time you look around`
      : null,
    b.sparPower
      ? lang === "zh"
        ? zhText`下一场切磋力量 +${b.sparPower}`
        : `+${b.sparPower} power in the next spar`
      : null,
    b.sparHp ? (lang === "zh" ? zhText`下一场切磋体力 +${b.sparHp}` : `+${b.sparHp} health in the next spar`) : null,
    b.sparLossCoins
      ? lang === "zh"
        ? zhText`下一场切磋输了也有 ${b.sparLossCoins} 金币`
        : `${b.sparLossCoins} coins even if the next spar is lost`
      : null,
  ].filter((x): x is string => !!x);
  if (!lines.length) return null;
  return (
    <section className="bonuses" aria-label={lang === "zh" ? "备好的加成" : "Bonuses ready"}>
      <p className="label">{lang === "zh" ? "备好的加成" : "Ready for next time"}</p>
      <ul>
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </section>
  );
}

export function QuestPanel() {
  const t = useT();
  const { lang } = useLang();
  const { world, claim } = useWorld();
  const pet = useGame((s) => s.pet);
  const onChain = useChain((s) => s.record !== null);
  if (!pet) return null;
  const view = { world, counts: pet.counts, stage: stageOf(pet, now()), onChain };
  const shown = QUESTS.map((q) => ({ q, st: questState(q, view, world.claimed) })).filter((x) => x.st !== "locked");
  shown.sort((a, b) => ["ready", "active", "claimed"].indexOf(a.st) - ["ready", "active", "claimed"].indexOf(b.st));
  return (
    <ul className="quests">
      {shown.map(({ q, st }) => {
        const p = Math.min(q.need, q.progress(view));
        return (
          <li key={q.id} className={`quest ${st}`}>
            <div className="bag-text">
              <b>{q.title[lang]}</b>
              <span>
                {q.goal[lang]} · {p}/{q.need}
              </span>
              <div className="bar" aria-hidden="true">
                <b style={{ transform: `scaleX(${p / q.need})`, background: "var(--sky)" }} />
              </div>
            </div>
            {st === "ready" ? (
              <button type="button" className="btn primary" onClick={() => claim(q.id)}>
                {t("quest.claim")}
              </button>
            ) : (
              <span className="quest-state">
                {st === "claimed" ? t("quest.done") : q.story ? t("quest.inStory") : `+${q.reward.coins}`}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export const HOME_ROOM = HOME;

/** D2: on a market day, the Corner Shop's stall with the day's rare thing (sold once, while the day lasts). */
function MarketStall() {
  const { lang } = useLang();
  const zh = lang === "zh";
  const world = useWorld((s) => s.world);
  const buyMarket = useWorld((s) => s.buyMarket);
  const h = happeningAt(world, now());
  if (h.kind !== "market" || world.room !== MARKET_ROOM) return null;
  const it = ITEM[h.item]!;
  const sold = happeningUsed(world, now());
  // D24: the last one goes at half price in the evening
  const price = marketPrice(world, now());
  const evening = villageEvening(world, now());
  return (
    <section className="market-stall">
      <p className="label">{zh ? "今天的集市摊" : "Today's market stall"}</p>
      <ul className="bag-list">
        <li className="bag-item">
          <img className="pixel" src={it.art} alt="" width={40} height={40} />
          <div className="bag-text">
            <b>{it.name[zh ? "zh" : "en"]}</b>
            <span>
              {zh ? "只在今天卖，平时只能找到。" : "On sale today only; any other day it has to be found."}
              {evening ? (zh ? " 傍晚了，最后一个半价。" : " It is evening: the last one is half price.") : ""}
            </span>
          </div>
          <button
            type="button"
            className="btn primary"
            disabled={sold || world.coins < price}
            onClick={() => buyMarket()}
            aria-label={rowAct(
              sold ? (zh ? "已买" : "Bought") : `${zh ? "买" : "Buy"} · ${price}`,
              it.name[zh ? "zh" : "en"],
              zh ? "zh" : "en",
            )}
          >
            {sold ? (zh ? "已买" : "Bought") : `${zh ? "买" : "Buy"} · ${price}`}
          </button>
        </li>
      </ul>
    </section>
  );
}
