/**
 * Row T (BUILD-STATUS 398): the circuit toy in the game's Mind tab, for this pet's own brain. Open at the top for a
 * pet's first three days, so the first thing a new player meets there is a brain they can try; folded after that, above
 * the finer Sandbox.
 */
import { useMemo } from "react";
import { useReducedMotion } from "motion/react";
import type { Pet } from "@lingxi/game";
import { useLang } from "../i18n";
import { brainOf } from "../game/store";
import { recordOf } from "../game/chain";
import { deployment } from "../game/network";
import { now } from "../game/gameClock";
import { chainTarget } from "../game/toyChain";
import { askLive } from "../game/toyLive";
import { CircuitToy } from "./CircuitToy";
import { zhText } from "../i18n/spaced";

/** How long the toy stands open at the top of the Mind tab for a new pet. */
const OPEN_DAYS = 3;

export function MindToy({ pet }: { pet: Pet }) {
  const zh = useLang((s) => s.lang) === "zh";
  const reduce = useReducedMotion() ?? false;
  const brain = useMemo(() => brainOf(pet), [pet]);
  const record = recordOf(pet);
  const target = useMemo(
    () => chainTarget(pet, record, deployment?.circuits ?? {}),
    // the target changes only with the mind and the record's brain
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pet.line, pet.lessons, pet.instincts, pet.family, pet.outside, pet.growth, record?.petId, record?.brainKey],
  );
  const at = now();
  const hour = new Date(at).getHours();
  const toy = <CircuitToy pet={pet} brain={brain} target={target} hour={hour} reduceMotion={reduce} ask={askLive} />;
  const title = zh ? zhText`试试${pet.name}的大脑` : `Try ${pet.name}'s brain`;
  if (at - pet.bornAt < OPEN_DAYS * 86_400_000)
    return (
      <div className="mind-toy">
        <p className="label">{title}</p>
        {toy}
      </div>
    );
  return (
    <details className="mind-toy">
      <summary>{title}</summary>
      {toy}
    </details>
  );
}
