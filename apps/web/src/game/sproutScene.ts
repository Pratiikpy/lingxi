/**
 * Row V: Sprout, the village pet, on the green (room 49). Its brain is this week's (the village's lessons on the gentle
 * starter line) and it senses the town's care today and the hour (sproutSenses), so what it wants and its mood come
 * from its own circuit, the same for everyone at the same moment. Coming by the green, feeding and petting are each
 * once a day per voter key. The village's signing code (game/village.ts) is loaded only when the green is reached.
 */
import { create } from "zustand";
import { type Rule, runBeat, stateBits, timeOfDay, encodeSenses, decodeOutput } from "@lingxi/brain";
import { type TownToday, type VillageCare, sproutSenses, villageProgram } from "@lingxi/game";
import { MINT } from "@lingxi/art";

export const SPROUT_NAME = { en: "Sprout", zh: "小苗" } as const;

const SITTING = { en: "Just sitting in the sun.", zh: "就在太阳下坐坐。" };
const WANT_LINES: Record<number, { en: string; zh: string }> = {
  0: SITTING,
  1: { en: "Is there a snack?", zh: "有吃的吗？" },
  2: { en: "Play with me!", zh: "陪我玩！" },
  3: { en: "Sleepy… so sleepy.", zh: "困……好困。" },
  4: { en: "What's over there?", zh: "那边是什么？" },
  5: { en: "Hmph.", zh: "哼。" },
  6: { en: "Hug?", zh: "抱抱？" },
  7: { en: "I found something for you!", zh: "我找到个东西给你！" },
};

/**
 * P34: what a want sounds like while Sprout is being cared for. Fed, its brain wants to eat, which is it eating, not
 * asking for food; petted, resting is enjoying it and wanting a cuddle is leaning in. Any other want keeps its everyday line.
 */
const CARE_LINES: Record<VillageCare, Partial<Record<number, { en: string; zh: string }>>> = {
  visit: {},
  feed: { 1: { en: "Yum! Thank you.", zh: "好吃！谢谢你。" } },
  pet: {
    0: { en: "Mm, that's nice.", zh: "嗯，好舒服。" },
    6: { en: "Hehe. More, please.", zh: "嘿嘿，再摸摸。" },
  },
};

export interface SproutState {
  lessons: Rule[];
  today: TownToday;
  cared: VillageCare[];
  week: number | null;
  /** read from the server at least once */
  known: boolean;
  /** asks the server for the week, the town's care today and this device's */
  refresh: () => Promise<void>;
  /** comes by, feeds or pets Sprout; the reason when the server refused */
  care: (what: VillageCare) => Promise<{ ok: true } | { ok: false; reason: string }>;
}

export const useSprout = create<SproutState>((set, get) => ({
  lessons: [],
  today: { came: 0, fed: 0, petted: 0 },
  cared: [],
  week: null,
  known: false,
  refresh: async () => {
    const v = await (await import("./village")).readVillage();
    if (!v) return;
    set({ lessons: v.lessons, today: v.today, cared: v.me?.cared ?? [], week: v.week, known: true });
  },
  care: async (what) => {
    const village = await import("./village");
    let week = get().week;
    if (week === null) {
      await get().refresh();
      week = get().week;
    }
    if (week === null) return { ok: false, reason: "offline" };
    // a key the board has never met is introduced first (any signed request does that)
    const r = await village.careFor(week, what);
    if (!r.ok) return { ok: false, reason: r.reason };
    set((s) => ({ today: r.today, cared: s.cared.includes(what) ? s.cared : [...s.cared, what] }));
    return { ok: true };
  },
}));

/** What Sprout wants and its mood now, from its own brain: the town's care today, the hour, this player's visit. */
export function sproutNow(
  s: Pick<SproutState, "lessons" | "today" | "cared">,
  hour: number,
  doing: VillageCare | null,
) {
  const program = villageProgram(s.lessons);
  const senses = sproutSenses(s.today, timeOfDay(hour), s.cared.includes("visit"), doing);
  const beat = runBeat(program, new Array<number>(stateBits(program)).fill(0), encodeSenses(senses));
  const out = decodeOutput(beat.out);
  const line = (doing ? CARE_LINES[doing][out.want] : undefined) ?? WANT_LINES[out.want] ?? SITTING;
  return { want: out.want, mood: out.mood, line };
}

/** Sprout as the scene draws it: on the right of the green (scene pixels, as the residents stand), in mint. */
export function sproutInScene(s: Pick<SproutState, "lessons" | "today" | "cared">, lang: "en" | "zh", saidAt: number) {
  const now = sproutNow(s, new Date().getHours(), null);
  return {
    id: "village",
    name: SPROUT_NAME[lang],
    line: "gentle",
    stage: "baby",
    mood: now.mood,
    say: { text: now.line[lang], at: saidAt },
    look: { palette: { key: "mint", colors: MINT }, outfitAt: () => ({}), x: 100 },
  };
}
