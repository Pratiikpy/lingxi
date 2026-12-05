/**
 * The free part of a pet's growing-up days (plan 47 A5) as the Pet page says it: each day's party at home by the pet's
 * own age on this device. Shared by the free row (every build) and the row with the keepsakes (where deployed).
 */
import type { Milestone } from "@lingxi/world";
import { milestoneAt, partyFlag } from "@lingxi/world";
import { zhText } from "../../i18n/spaced";

type Lang = "en" | "zh";

export const dayText = (ms: number, lang: Lang): string =>
  new Date(ms).toLocaleDateString(lang === "zh" ? "zh-CN" : "en", { year: "numeric", month: "short", day: "numeric" });

/** What a day's free party is for a pet: celebrated, today, on a date, or (周岁) still being made. */
export function freeLine(m: Milestone, bornAt: number, flags: readonly string[], at: number, lang: Lang): string {
  const L = (en: string, zh: string) => (lang === "zh" ? zh : en);
  const freeAt = milestoneAt(bornAt, m.day);
  if (m.later)
    return L(
      zhText`抓周 on ${dayText(freeAt, lang)}: the scene is still being made, ready before the first pet turns one`,
      zhText`${dayText(freeAt, lang)} 抓周：场景还在准备，会在第一只宠物周岁前做好`,
    );
  if (flags.includes(partyFlag(bornAt, m.day))) return L("Celebrated at home", "已经在家里庆祝过");
  if (freeAt <= at) return L("Party today at home", "今天在家里开派对");
  return L(`Party at home on ${dayText(freeAt, lang)}`, zhText`${dayText(freeAt, lang)} 在家里开派对`);
}
