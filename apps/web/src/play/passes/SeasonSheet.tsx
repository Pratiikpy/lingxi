/**
 * The season's sheet (plan 47 A4, "How a player meets it" 1), opened from the home screen's season line: what the
 * season brings free for everyone (its line, its visitors, its rotating game), then the season pass shown on the
 * player's own pet with the courtyard's picture. Code fetched only when the sheet opens.
 */
import { SEASONAL, VISITORS, gameSeasonAt, nextWorldSeason, worldSeasonAt } from "@lingxi/game";
import { useLang } from "../../i18n";
import { now } from "../../game/gameClock";
import { useGame } from "../../game/store";
import { useYardUi } from "../../game/passesHere";
import { Sheet } from "../Sheets";
import { PassCard } from "./PassCard";
import "./passes.css";
import { zhText } from "../../i18n/spaced";

export function SeasonSheet() {
  const lang = useLang((s) => s.lang) === "zh" ? "zh" : "en";
  const L = (en: string, zh: string) => (lang === "zh" ? zh : en);
  const open = useYardUi((s) => s.seasonSheet);
  const pet = useGame((s) => s.pet);
  const at = now();
  const season = worldSeasonAt(at);
  const next = nextWorldSeason(at);
  const days = Math.max(1, Math.ceil((next.at - at) / 86_400_000));
  const visitors = VISITORS.filter((v) => v.need?.season === season.id && !v.need.line);
  const met = VISITORS.filter((v) => v.need?.season === season.id && !!v.need.line);
  const game = SEASONAL[gameSeasonAt(at)];
  return (
    <Sheet open={open} title={season.name[lang]} onClose={() => useYardUi.setState({ seasonSheet: false })}>
      <section className="chainpanel season-free" aria-labelledby="season-free-h">
        <p className="label" id="season-free-h">
          {L("Free this season, for everyone", "这一季，人人免费")}
        </p>
        <p className="season-air">{season.air[lang]}</p>
        <ul className="season-free-list">
          {visitors.length > 0 && (
            <li>
              <b>{L("Visitors", "来访的客人")}</b>
              <span className="small">
                {visitors.map((v) => v.name[lang]).join(L(", ", "、"))}
                {met.length > 0 &&
                  L(
                    `, and a once-in-a-season meeting for each kind of pet (${met.length} in all)`,
                    zhText`，还有每种宠物各一次的当季相遇（共 ${met.length} 位）`,
                  )}
              </span>
            </li>
          )}
          <li>
            <b>{L("The season's game", "当季小游戏")}</b>
            <span className="small">
              {L(
                `${game.en}: find the pet hidden in ${game.hideIn.en}.`,
                zhText`${game.zh}：在${game.hideIn.zh}里找到藏起来的宠物。`,
              )}
            </span>
          </li>
          <li>
            <b>{L("What comes next", "接下来")}</b>
            <span className="small">
              {L(
                `${next.season.name.en} in ${days} ${days === 1 ? "day" : "days"}. Every season comes round again every 16 weeks, so nothing is ever missed.`,
                zhText`${days} 天后是${next.season.name.zh}。每个季节每 16 周都会再来，什么都不会错过。`,
              )}
            </span>
          </li>
        </ul>
      </section>
      <hr className="divider" />
      <PassCard pet={pet} where="sheet" />
    </Sheet>
  );
}
