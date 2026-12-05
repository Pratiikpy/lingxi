/**
 * A pet's growing-up days in the game (plan 47 A5): on its 满月 (day 30) and 百日 (day 100), by its own age on this
 * device, a party plays once at home, a letter arrives, and on 满月 red eggs go in the bag. For every pet, with no
 * wallet: the keepsake made on X Layer is apart (keepsakes.ts). The party waits until the player is home with nothing
 * else open, then is marked as played in the save (WorldState.flags), so it plays once whatever happens after.
 */
import { create } from "zustand";
import { useEffect } from "react";
import { type Milestone, partiesDue, partyFlag } from "@lingxi/world";
import type { Pet } from "@lingxi/game";
import { now } from "./gameClock";
import { useMail } from "./mail";
import { useWorld } from "./world";
import { zhText } from "../i18n/spaced";

/** The party playing now, for the screen to show. */
export const useParty = create<{ party: { day: Milestone["day"]; name: string; bornAt: number } | null }>(() => ({
  party: null,
}));

/** How often a pet's age is looked at again while the game is open. */
const LOOK_EVERY_MS = 60_000;

const LETTERS: Record<
  number,
  (name: string) => { subject: { en: string; zh: string }; body: { en: string; zh: string } }
> = {
  30: (name) => ({
    subject: { en: `${name} is one month old`, zh: zhText`${name}满月啦` },
    body: {
      en: zhText`Thirty days since ${name} hatched. In Chinese families a baby's first full month is kept with red eggs for everyone, so there are two in your bag. If ${name} is kept on X Layer, its 满月 keepsake can be made on the Pet page: a page drawn on chain from its save, and a frame for the home.`,
      zh: zhText`${name}出壳整整三十天了。中国人家里孩子满月，要给大家分红鸡蛋，所以背包里放了两个。如果${name}存在 X Layer 上，可以在宠物页制作它的满月纪念：一页由链上存档画出的纪念页，还有一个摆在家里的相框。`,
    },
  }),
  100: (name) => ({
    subject: { en: `${name}'s hundred days`, zh: zhText`${name}的百日` },
    body: {
      en: zhText`A hundred days since ${name} hatched, and the neighbours came round to celebrate, as the Builders' Lane does for its own hundred days. If ${name} is kept on X Layer, its 百日 keepsake can be made on the Pet page: its page, a frame for the home, and a 长命锁 to wear.`,
      zh: zhText`${name}出壳一百天了，邻居们都来庆祝，就像建设者小巷过百日那样。如果${name}存在 X Layer 上，可以在宠物页制作它的百日纪念：纪念页、摆在家里的相框，还有一把可以戴的长命锁。`,
    },
  }),
};

/**
 * Give one pet's due parties: each is marked as played, its gift goes in the bag and its letter in the mailbox; the
 * last one due plays as the party. Returns the day that plays, or null when none is due.
 */
export function holdParties(pet: Pick<Pet, "bornAt" | "name">, at = now()): Milestone["day"] | null {
  const w = useWorld.getState().world;
  const due = partiesDue(pet.bornAt, at, w.flags ?? []);
  if (!due.length) return null;
  const flags = [...(w.flags ?? []), ...due.map((m) => partyFlag(pet.bornAt, m.day))];
  useWorld.getState().setWorld({ ...w, flags });
  for (const m of due) {
    if (m.gift) useWorld.getState().receive(m.gift.item, m.gift.n);
    const letter = LETTERS[m.day]?.(pet.name);
    if (letter)
      useMail.getState().write({
        id: partyFlag(pet.bornAt, m.day),
        at,
        ...letter,
        keepsake: true,
      });
  }
  const last = due[due.length - 1];
  if (!last) return null;
  useParty.setState({ party: { day: last.day, name: pet.name, bornAt: pet.bornAt } });
  return last.day;
}

/** Looks at the pet's age now and every minute; a due party plays once the player is home with nothing else open. */
export function useMilestones(pet: Pet | null, free: boolean): void {
  const bornAt = pet?.bornAt;
  const name = pet?.name;
  useEffect(() => {
    if (bornAt === undefined || name === undefined || !free) return;
    const look = () => {
      if (!useParty.getState().party) holdParties({ bornAt, name });
    };
    look();
    const t = setInterval(look, LOOK_EVERY_MS);
    return () => clearInterval(t);
  }, [bornAt, name, free]);
}
