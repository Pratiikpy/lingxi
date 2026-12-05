/**
 * Sparring partners: named pets with their own small brains, written in the
 * same rule language as a player's pet and read through the same fight pins
 * (see spar.ts). Each teaches something by beating you a particular way.
 */

import { type Program, type Rule, compileProgram, gateCount, validateProgram } from "@lingxi/brain";
import { composeProgram } from "./lessons";
import { shownName } from "./names";
import { gateBudget, skillRules } from "./skills";
import { halvesOf, mindExtra, parseCard } from "./family";
import type { Family } from "./pet";
import type { SparVersion } from "./spar";
import { zhText } from "@lingxi/world";

export interface Partner {
  id: string;
  name: { en: string; zh: string };
  /** drawn as a fruit fly: a brain brought in from TapeFly's brawl */
  look?: "fly" | "behemoth";
  /** its own colouring, so a partner of the same line and stage as the player's egg does not look like it (B7) */
  colours?: "lilac" | "mint" | "peach";
  line: "gentle" | "bold" | "curious";
  stage: "baby" | "child" | "teen" | "adult";
  level: number;
  blurb: { en: string; zh: string };
  /** its brain in LX-SPAR/3 and every later fight version */
  program: Program;
  /**
   * The brain it fought with before LX-SPAR/3, when that differs, so a fight already fought in an earlier version
   * replays exactly (B3b). Use `partnerProgram` rather than reading either directly.
   */
  programBefore3?: Program;
  /** a friend's pet that was born of two parents fights with both halves of its mind */
  family?: Family;
  /** a friend's own taught lessons (needed with family to rebuild both halves) */
  lessons?: Rule[];
  /** a friend's instinct switches */
  instincts?: number;
  /** a friend's owned circuit, taught as an everyday instinct */
  outside?: import("./pet").OutsideInstinct;
}

const P = (rules: unknown[], otherwise: { want: number; mood: number }) =>
  validateProgram({ version: "LX-PET/1", memory: [], rules, otherwise });

/** A partner's brain for a fight version: its earlier brain in fights before LX-SPAR/3, when it has one (B3b). */
export const partnerProgram = (p: Pick<Partner, "program" | "programBefore3">, version: SparVersion): Program =>
  p.programBefore3 && (version === "LX-SPAR/1" || version === "LX-SPAR/2") ? p.programBefore3 : p.program;

export const PARTNERS: readonly Partner[] = [
  {
    id: "plush",
    name: { en: "Plush", zh: "布偶" },
    colours: "lilac",
    line: "gentle",
    stage: "baby",
    level: 0,
    blurb: { en: "A soft practice partner. Mostly sits there.", zh: "软软的陪练布偶，大多数时候只是坐着。" },
    program: P(
      [
        { when: { hunger: [2, 3] }, then: { want: 1, mood: 0 } },
        { when: { time: [3] }, then: { want: 0, mood: 0 } },
      ],
      { want: 3, mood: 0 },
    ),
  },
  {
    id: "pip",
    name: { en: "Pip the Pouncer", zh: "爱扑的皮皮" },
    line: "bold",
    stage: "child",
    level: 0,
    blurb: {
      en: "Pounces whenever it has the energy. A pet that guards every round beats it more often than not.",
      zh: "一有力气就扑过来。每回合都防守的宠物多半能赢它。",
    },
    program: P(
      [
        { when: { energy: [0, 1] }, then: { want: 3, mood: 1 } },
        { when: { time: [3] }, then: { want: 2, mood: 2 } },
        { when: { hunger: [2, 3] }, then: { want: 1, mood: 1 } },
      ],
      { want: 2, mood: 1 },
    ),
  },
  {
    id: "juniper",
    name: { en: "Juniper the Trickster", zh: "鬼灵精朱妮" },
    line: "curious",
    stage: "teen",
    level: 0,
    blurb: {
      en: "Charms you in the first rounds, dodges your pounces, pounces the rest of the time, and finishes you off when you are worn down.",
      zh: "开局几回合先对你卖萌，躲开你的扑击，其余时候扑过来，你快不行时就收尾。",
    },
    program: P(
      [
        { when: { clean: [0, 1] }, then: { want: 2, mood: 3 } },
        { when: { action: [2] }, then: { want: 4, mood: 2 } },
        // charms you in the opening rounds; the fight sends the phase as time 1 for rounds 1-3 (B3b)
        { when: { time: [1] }, then: { want: 6, mood: 2 } },
        { when: { energy: [0, 1] }, then: { want: 3, mood: 1 } },
        { when: { hunger: [3] }, then: { want: 1, mood: 1 } },
      ],
      { want: 2, mood: 2 },
    ),
    // before LX-SPAR/3 the charm waited for time 0, which no fight sends, so it never charmed; kept for those fights
    programBefore3: P(
      [
        { when: { clean: [0, 1] }, then: { want: 2, mood: 3 } },
        { when: { action: [2] }, then: { want: 4, mood: 2 } },
        { when: { time: [0] }, then: { want: 6, mood: 2 } },
        { when: { energy: [0, 1] }, then: { want: 3, mood: 1 } },
        { when: { hunger: [3] }, then: { want: 1, mood: 1 } },
      ],
      { want: 2, mood: 2 },
    ),
  },
  {
    id: "mallow",
    name: { en: "Mallow the Wall", zh: "城墙棉花糖" },
    line: "gentle",
    stage: "adult",
    level: 1,
    blurb: { en: "Guards, waits for you to rest, then strikes.", zh: "先防守，等你休息时再出手。" },
    program: P(
      [
        { when: { event: [3] }, then: { want: 5, mood: 1 } },
        { when: { hunger: [2, 3] }, then: { want: 1, mood: 1 } },
        { when: { event: [2] }, then: { want: 2, mood: 3 } },
        { when: { energy: [0] }, then: { want: 3, mood: 1 } },
        { when: { joy: [0], energy: [2, 3] }, then: { want: 2, mood: 2 } },
      ],
      { want: 5, mood: 1 },
    ),
  },
];

/** A sparring partner by index; indexes come from dailyPartnerIndex, always in range, so one out of range is a bug. */
export const partnerAt = (i: number): Partner => {
  const p = PARTNERS[i];
  if (!p) throw new Error(`no sparring partner ${i} (there are ${PARTNERS.length})`);
  return p;
};

const STAGES = ["baby", "child", "teen", "adult"] as const;

/**
 * A friend's pet as a sparring partner, from the card shared in a live room.
 * Everything in the card is untrusted: the lessons must validate as a program
 * and compile within the brain's size budget, or there is no spar.
 */
export function friendPartner(card: {
  id: string;
  name: string;
  line: string;
  stage: string;
  lessons: string;
}): Partner | null {
  const line = (["gentle", "bold", "curious"] as const).find((l) => l === card.line);
  const parsed = parseCard(card.lessons);
  if (!line || !parsed) return null;
  try {
    const program = composeProgram(line, parsed.lessons, parsed.instincts, mindExtra(parsed.growth));
    const minds = parsed.family ? halvesOf(parsed.family, parsed.lessons, skillRules(parsed.growth)) : [program];
    for (const m of minds) if (gateCount(compileProgram(m)) > gateBudget(parsed.growth)) return null;
    const grown = card.stage === "elder" ? "adult" : card.stage;
    const stage = STAGES.find((s) => s === grown) ?? "baby";
    const name = shownName(card.name, 12) || "Friend";
    return {
      id: `friend:${card.id}`,
      name: { en: name, zh: name },
      line,
      stage,
      level: card.stage === "elder" ? 2 : stage === "teen" || stage === "adult" ? 1 : 0,
      blurb: {
        en: `${name}'s real brain, with everything it has been taught.`,
        zh: zhText`${name}真实的大脑，带着它学过的一切。`,
      },
      program,
      lessons: parsed.lessons,
      ...(parsed.instincts ? { instincts: parsed.instincts } : {}),
      ...(parsed.family ? { family: parsed.family } : {}),
      ...(parsed.outside ? { outside: parsed.outside } : {}),
    };
  } catch {
    return null;
  }
}
