// @vitest-environment happy-dom
/**
 * HB3-7 (frame test, Half B batch 3): on the proof page, after "Reading this pet from X Layer..." the facts list dropped
 * 64 to 85 px when the pet's picture came, because its waiting place held the picture alone and the caption beside it
 * (its name, the note and whether the picture matches) is taller on a phone. The waiting place holds the caption's lines
 * too, laid out unseen.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { unpackState } from "@lingxi/game";
import type { ChainPet } from "@lingxi/chain";
import { PetFacts } from "./PetFacts";
import { T } from "./verifyText";

const pet: ChainPet = {
  id: 7n,
  owner: "0x0000000000000000000000000000000000000007",
  processor: "0x0000000000000000000000000000000000000000",
  brainId: 1n,
  line: 0,
  brainBits: 32,
  day: 3,
  born: 1_764_000_000,
  checkedAt: 1_764_100_000,
  logHash: `0x${"0".repeat(64)}`,
  state: 0n,
  parentA: 0n,
  parentB: 0n,
};

const facts = (meta: { name: string; image?: string; same?: boolean } | undefined) => {
  const html = renderToStaticMarkup(
    createElement(PetFacts, {
      lang: "en",
      pet,
      state: unpackState(pet.state, pet.brainBits),
      meta,
      colour: 0,
      gates: 0,
      unsaved: false,
      starterOf: null,
      proven: false,
    }),
  );
  const box = document.createElement("div");
  box.innerHTML = html;
  return box;
};

describe("the proof page's picture while it is read (HB3-7)", () => {
  it("holds the caption's lines as well as the picture, so the facts below do not drop when it comes", () => {
    const wait = facts(undefined).querySelector(".v-picture-wait");
    expect(wait).not.toBeNull();
    const held = wait!.querySelector("figcaption.v-picture-hold");
    expect(held, "the caption's place is held").not.toBeNull();
    expect(held!.textContent).toContain(T.en.pictureNote);
    expect(held!.textContent).toContain(T.en.pictureSame);
  });
});
