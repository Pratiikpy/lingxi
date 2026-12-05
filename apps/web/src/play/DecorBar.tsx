/** The decorate bar over the home room: buy pieces with coins, pick one, tap the room to place it. */

import { useEffect, useRef, useState } from "react";
import {
  CHAIN_DECOR,
  COMMISSIONS,
  DECOR,
  ITEM,
  PASS_DECOR,
  YARD_SPACES,
  decorOf,
  roomCapacity,
  stageReached,
  yardDress,
  yardOf,
} from "@lingxi/world";
import { decorArt } from "../scene/decorArt";
import { useYardUi } from "../game/passesHere";
import { stageOf } from "@lingxi/game";
import { useGame } from "../game/store";
import { now } from "../game/gameClock";
import { type Key, useLang, useT } from "../i18n";
import { useWorld } from "../game/world";
import { play } from "../game/sound";
import "./decor.css";
import { zhText } from "../i18n/spaced";

export function DecorIcon({ rows, colors }: { rows: readonly string[]; colors: Record<string, string> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = Math.max(...rows.map((r) => r.length));
    el.width = w;
    el.height = rows.length;
    const ctx = el.getContext("2d")!;
    ctx.clearRect(0, 0, w, rows.length);
    rows.forEach((r, y) => {
      for (let x = 0; x < r.length; x++) {
        const c = colors[r[x]!];
        if (c) {
          ctx.fillStyle = c;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    });
  }, [rows, colors]);
  return <canvas ref={ref} className="pixel decor-icon" aria-hidden="true" />;
}

/**
 * The Decorate bar over the top of the room. With no piece in hand it shows one shelf at a time (the pieces, or the
 * Builder's commissions); once a piece is picked it folds into a slim strip, so the room below is free to tap (P3a: on
 * a phone the full bar once covered the whole room, and nothing could be placed).
 */
export function DecorBar({
  selected,
  onSelect,
  onDone,
}: {
  selected: string | null;
  onSelect: (id: string | null) => void;
  onDone: () => void;
}) {
  const t = useT();
  const { lang } = useLang();
  const world = useWorld((s) => s.world);
  const buy = useWorld((s) => s.buyDecor);
  const [shelf, setShelf] = useState<"pieces" | "commissions">("pieces");
  const d = decorOf(world);
  // in the courtyard (plan 47 A4) pieces go into its own eight spaces
  const inYard = useYardUi((s) => s.inYard) && !!yardDress(world);
  const yard = yardOf(world);
  const zh = lang === "zh";
  const count = (
    <span className="decor-count">
      {inYard
        ? zh
          ? zhText`小院 ${yard.placed.length}/${YARD_SPACES}`
          : `Courtyard ${yard.placed.length} of ${YARD_SPACES}`
        : t("decor.count" as Key, { n: d.placed.length, cap: roomCapacity(world) })}
    </span>
  );
  const done = (
    <button type="button" className="btn primary" onClick={() => (play("tap"), onDone())}>
      {t("decor.done")}
    </button>
  );
  const inHand = selected ? decorArt(selected) : null;
  if (inHand)
    return (
      <div className="decor-bar placing" role="toolbar" aria-label={t("decor.title")}>
        <div className="decor-head">
          <DecorIcon rows={inHand.rows} colors={inHand.colors} />
          <b>{t("decor.placing" as Key, { name: inHand.name[lang as "en" | "zh"] })}</b>
          <button type="button" className="btn" onClick={() => (play("tap"), onSelect(null))}>
            {t("decor.change" as Key)}
          </button>
          {done}
        </div>
        <div className="decor-line">
          <p className="decor-hint">{t("decor.tapRoom" as Key)}</p>
          {count}
        </div>
      </div>
    );
  return (
    <div className="decor-bar" role="toolbar" aria-label={t("decor.title")}>
      <div className="decor-head">
        <div className="decor-what">
          <b>{t("decor.title")}</b>
          <span>{t("decor.coins" as Key, { n: world.coins })}</span>
          {count}
        </div>
        {done}
      </div>
      <p className="decor-hint">{t("decor.hint")}</p>
      <div className="decor-shelves" role="tablist">
        {(["pieces", "commissions"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={shelf === k}
            className={`decor-shelf${shelf === k ? " on" : ""}`}
            onClick={() => (play("tap"), setShelf(k))}
          >
            {t((k === "pieces" ? "decor.tabPieces" : "decor.tabCommissions") as Key)}
          </button>
        ))}
      </div>
      {shelf === "pieces" ? (
        <ul className="decor-list" role="tabpanel">
          {[
            ...DECOR.filter((p) => !p.commission && (!p.gift || d.owned.includes(p.id))),
            ...CHAIN_DECOR.filter((p) => (d.chainHeld ?? []).includes(p.id)),
            // a season pass's pieces and a keepsake's frames (plan 47), while a wallet holds them
            ...Object.keys(PASS_DECOR)
              .filter((id) => (d.chainHeld ?? []).includes(id))
              .map((id) => ({ ...decorArt(id)!, price: 0 })),
          ].map((p) => {
            // an on-chain piece is placed while a wallet holds it (plan 4.6); it is never bought here
            const owned = d.owned.includes(p.id) || (!!p.chain && (d.chainHeld ?? []).includes(p.id));
            const placed = d.placed.some((x) => x.id === p.id) || yard.placed.some((x) => x.id === p.id);
            return (
              <li key={p.id}>
                <button
                  type="button"
                  className={`decor-piece${owned ? "" : " shop"}`}
                  onClick={() => {
                    if (owned) {
                      play("tap");
                      onSelect(p.id);
                    } else if (buy(p.id)) onSelect(p.id);
                  }}
                >
                  <DecorIcon rows={p.rows} colors={p.colors} />
                  <span>{p.name[lang as "en" | "zh"]}</span>
                  <small>
                    {owned ? (placed ? "✓" : p.chain ? "⛓" : "") : t("decor.buy" as Key, { price: p.price })}
                  </small>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <Commissions onSelect={onSelect} />
      )}
    </div>
  );
}

const STAGE_NAME: Record<string, [string, string]> = {
  child: ["child", "幼年"],
  teen: ["teen", "少年"],
  adult: ["adult", "成年"],
  elder: ["elder", "老年"],
};

/** The Builder's commissions (G6): made to order from planks, bars and stone blocks, one or two for each stage. */
function Commissions({ onSelect }: { onSelect: (id: string | null) => void }) {
  const { lang } = useLang();
  const zh = lang === "zh";
  const world = useWorld((s) => s.world);
  const commission = useWorld((s) => s.commission);
  const pet = useGame((s) => s.pet);
  const stage = pet ? stageOf(pet, now()) : "baby";
  const d = decorOf(world);
  return (
    <section className="decor-commissions" role="tabpanel" aria-label={zh ? "建设者的委托" : "Builder's commissions"}>
      <p className="decor-hint">
        {zh
          ? "用金币和材料（木板、金属条、石块）定做，宠物长大一个阶段就多一件可以做。"
          : "Made to order for coins and materials (planks, metal bars, stone blocks). Each stage your pet reaches opens more."}
      </p>
      <ul className="decor-list">
        {COMMISSIONS.map((p) => {
          const c = p.commission!;
          const owned = d.owned.includes(p.id);
          const placed = d.placed.some((x) => x.id === p.id);
          const open = stageReached(stage, c.stage);
          const mats = c.ins
            .map((x) => `${ITEM[x.item]?.name[zh ? "zh" : "en"] ?? ""} ×${x.amount}`)
            .join(zh ? "、" : ", ");
          const have = c.ins.every((x) => (world.bag[x.item] ?? 0) >= x.amount) && world.coins >= p.price;
          const status = owned
            ? placed
              ? "✓"
              : ""
            : !open
              ? zh
                ? zhText`${STAGE_NAME[c.stage]![1]}起`
                : `from ${STAGE_NAME[c.stage]![0]}`
              : zh
                ? zhText`${p.price} 金币 + ${mats}`
                : `${p.price} coins + ${mats}`;
          return (
            <li key={p.id}>
              <button
                type="button"
                className={`decor-piece${owned ? "" : " shop"}${!owned && (!open || !have) ? " locked" : ""}`}
                aria-label={owned ? p.name[zh ? "zh" : "en"] : `${p.name[zh ? "zh" : "en"]}: ${status}`}
                onClick={() => {
                  if (owned) {
                    play("tap");
                    onSelect(p.id);
                  } else if (commission(p.id)) onSelect(p.id);
                }}
              >
                <DecorIcon rows={p.rows} colors={p.colors} />
                <span>{p.name[zh ? "zh" : "en"]}</span>
                <small>{status}</small>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
