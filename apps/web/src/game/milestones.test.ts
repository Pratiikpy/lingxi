/** Plan 47 A5: a pet's growing-up party plays once, on its day, with its letter and (on 满月) red eggs in the bag. */
import { beforeEach, describe, expect, it } from "vitest";
import { RED_EGG_ITEM, partyFlag } from "@lingxi/world";
import { useWorld } from "./world";
import { useMail } from "./mail";
import { holdParties, useParty } from "./milestones";

const DAY = 86_400_000;
const born = Date.UTC(2026, 10, 20, 8);
const pet = { bornAt: born, name: "Mochi" };

describe("holdParties", () => {
  beforeEach(() => {
    useParty.setState({ party: null });
    useMail.setState({ local: [] });
    const w = useWorld.getState().world;
    useWorld.setState({ world: { ...w, flags: [], bag: {} } });
  });

  it("does nothing before day 30", () => {
    expect(holdParties(pet, born + 29 * DAY)).toBeNull();
    expect(useParty.getState().party).toBeNull();
    expect(useWorld.getState().world.bag[RED_EGG_ITEM]).toBeUndefined();
  });

  it("on day 30 plays the 满月 party once: red eggs in the bag, a letter with a way to the keepsake", () => {
    expect(holdParties(pet, born + 30 * DAY + 5)).toBe(30);
    expect(useParty.getState().party).toEqual({ day: 30, name: "Mochi", bornAt: born });
    expect(useWorld.getState().world.bag[RED_EGG_ITEM]).toBe(2);
    expect(useWorld.getState().world.flags).toContain(partyFlag(born, 30));
    const letter = useMail.getState().local.find((l) => l.id === partyFlag(born, 30));
    expect(letter?.keepsake).toBe(true);
    expect(letter?.subject.zh).toContain("满月");
    // never again for the same pet
    useParty.setState({ party: null });
    expect(holdParties(pet, born + 31 * DAY)).toBeNull();
    expect(useWorld.getState().world.bag[RED_EGG_ITEM]).toBe(2);
  });

  it("a pet first seen past day 100 gets both days' gifts and letters, and plays the 百日 party", () => {
    expect(holdParties(pet, born + 120 * DAY)).toBe(100);
    expect(useWorld.getState().world.bag[RED_EGG_ITEM]).toBe(2);
    expect(
      useMail
        .getState()
        .local.map((l) => l.id)
        .sort(),
    ).toEqual([partyFlag(born, 100), partyFlag(born, 30)].sort());
  });
});
