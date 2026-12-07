/**
 * A pet's growing-up party (plan 47 A5), played once at home. 满月 (day 30): the pet among red eggs, under drifting
 * paper confetti. 百日 (day 100): the Builders' Lane's own 百日庆 come home, the neighbours from the lane standing round
 * a cake with its candles lit. Both say where the keepsake is made. Modal over the room; closes with its button or Esc.
 */
import { useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { drawPet, boundingBox } from "@lingxi/art";
import { BUILDER_PETS, stageOf } from "@lingxi/game";
import { useLang } from "../../i18n";
import { play } from "../../game/sound";
import { now } from "../../game/gameClock";
import { useGame } from "../../game/store";
import { useParty } from "../../game/milestones";
import { useYardUi } from "../../game/passesHere";
import { useOwnFounder } from "../../game/founderMarks";
import { useDialogBesidesParty } from "../app/useDialogOpen";
import { paletteOf } from "../../scene/palette";
import { BuilderArt } from "../BuilderArt";
import { Sprite } from "../Sprite";
import "../family.css";
import "./keepsakes.css";
import { zhText } from "../../i18n/spaced";

/** the lane's neighbours who come to a pet's 百日, one on each side (Behemoth stays to run) */
const GUESTS = BUILDER_PETS.filter((b) => b.mind.kind === "pet").slice(0, 2);

export function MilestoneParty() {
  const lang = useLang((s) => s.lang) === "zh" ? "zh" : "en";
  const L = (en: string, zh: string) => (lang === "zh" ? zh : en);
  const party = useParty((s) => s.party);
  const pet = useGame((s) => s.pets.find((p) => p.bornAt === party?.bornAt) ?? null);
  const founder = useOwnFounder(pet);
  const close = useRef<HTMLButtonElement>(null);
  // HB5-1: a party due as the game opens was set before the welcome back came up and drawn over it, hiding it; it waits
  // for any other dialog to close, then plays
  const waiting = useDialogBesidesParty();
  const art = useMemo(() => {
    if (!pet) return null;
    const st = stageOf(pet, now());
    const drawn = (st === "elder" ? "adult" : st) as "baby" | "child" | "teen" | "adult";
    const canvas = drawPet(pet.line, drawn, { expression: "sparkly", ...(pet.form ? { form: pet.form } : {}) });
    const b = boundingBox(canvas);
    return { canvas, crop: { x: b.x - 1, y: b.y - 1, w: b.w + 2, h: b.h + 2 } };
  }, [pet]);
  useEffect(() => {
    if (!party || waiting) return;
    play("success");
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && useParty.setState({ party: null });
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [party, waiting]);
  if (!party || waiting) return null;
  const hundred = party.day === 100;
  const done = () => (play("tap"), useParty.setState({ party: null }));
  const toKeepsake = () => (play("tap"), useParty.setState({ party: null }), useYardUi.setState({ askTab: "me" }));
  return createPortal(
    <div
      className="fam-modal party-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="party-h"
      aria-describedby="party-p"
    >
      <div className={`fam-card party-card party-${party.day}`}>
        <div className="party-scene" aria-hidden="true">
          <span className="party-confetti" />
          {hundred && (
            <span className="party-guests">
              {GUESTS.map((b) => (
                <span key={b.id} className="party-guest">
                  <BuilderArt b={b} scale={2} ms={now()} />
                </span>
              ))}
            </span>
          )}
          <span className="party-pet">
            {art && pet && (
              <Sprite canvas={art.canvas} palette={paletteOf(pet.line, founder)} scale={3} crop={art.crop} label="" />
            )}
          </span>
          {hundred ? (
            <span className="lane-cake party-cake">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className="candle is-lit" />
              ))}
            </span>
          ) : (
            <img className="pixel party-eggs" src="art/items/garden/red_egg.png" alt="" width={72} height={72} />
          )}
        </div>
        <h3 id="party-h">
          {hundred
            ? L(zhText`${party.name}'s hundred days · 百日`, zhText`${party.name}百日啦`)
            : L(zhText`${party.name}'s full month · 满月`, zhText`${party.name}满月啦`)}
        </h3>
        <p id="party-p">
          {hundred
            ? L(
                `A hundred days since ${party.name} hatched. The neighbours from the Builders' Lane came round, as the lane does for its own hundred days, and every candle is lit.`,
                zhText`${party.name}出壳一百天了。建设者小巷的邻居们都来了，就像小巷过自己的百日那样，每根蜡烛都点亮了。`,
              )
            : L(
                `Thirty days since ${party.name} hatched. Red eggs for everyone, as a family hands them round for a baby's first month: two are in your bag.`,
                zhText`${party.name}出壳整整三十天了。像家里给满月的孩子分红鸡蛋那样，给大家都分了：背包里有两个。`,
              )}
        </p>
        <p className="small">
          {L(
            "A letter about it is in your mailbox. A pet kept on X Layer can have this day's keepsake made on its Pet page.",
            "信箱里有一封关于今天的信。存在 X Layer 上的宠物，可以在宠物页制作这一天的纪念。",
          )}
        </p>
        <div className="row">
          <button ref={close} type="button" className="btn primary" onClick={done}>
            {L("Celebrate", "庆祝一下")}
          </button>
          <button type="button" className="btn" onClick={toKeepsake}>
            {L("See its growing-up days", "看看成长纪念")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
