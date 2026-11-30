// @vitest-environment happy-dom
/**
 * R101: the pet's name in the room's header is never cut inside a word while a smaller size would hold it. On a phone
 * "Numibo" was drawn "Numib" over "o" (R75's overflow-wrap, meant to put "Piggy Jay" on two lines, also broke one-word
 * names). The name now steps down from its own size to a floor until its longest word fits; only a word too long even
 * at the floor breaks. The steps are chosen here from a measure; the browser's own layout is checked in
 * e2e/specs/header-name.spec.ts.
 */
import { describe, expect, it } from "vitest";
import { NAME_MIN_PX, WHOLE_MIN_PX, characters, fitName, fittedSize, longestFitting } from "./fitName";

describe("the size the header's name is drawn at (R101)", () => {
  it("keeps its own size when its words fit", () => {
    expect(fittedSize(18, NAME_MIN_PX, () => true)).toBe(18);
  });
  it("steps down only as far as the longest word needs", () => {
    // a word 62 px wide at 18 px, in a 56 px box: it fits from 16 px down (width in proportion to size)
    const fits = (size: number) => (62 * size) / 18 <= 56;
    expect(fittedSize(18, NAME_MIN_PX, fits)).toBe(16);
  });
  it("stops at the floor when even that is too wide: the word then breaks, as before", () => {
    expect(fittedSize(18, NAME_MIN_PX, () => false)).toBe(NAME_MIN_PX);
  });
  it("the floor is a heading's size still read at a glance", () => {
    expect(NAME_MIN_PX).toBe(14);
  });
});

describe("a name two lines cannot hold, shortened between its characters (R104)", () => {
  it("counts a character as a reader sees it: an emoji, a Chinese character, a letter", () => {
    expect(characters("Mochi")).toHaveLength(5);
    expect(characters("小团子")).toEqual(["小", "团", "子"]);
    expect(characters("Bo👩‍🚀")).toEqual(["B", "o", "👩‍🚀"]);
  });
  it("keeps the most characters that fit with the ellipsis after them", () => {
    const chars = characters("小团子球球球球球球球球球");
    // a box that holds eight characters' width, the ellipsis counting as one
    expect(longestFitting(chars, (shown) => characters(shown).length <= 8)).toBe(7);
    expect(longestFitting(chars, () => true)).toBe(chars.length);
    expect(longestFitting(chars, () => false)).toBe(0);
  });
});

/**
 * P7: a one-word name in a phone's header box (59 px at 390) is drawn whole as small as WHOLE_MIN_PX before a word is
 * broken. The element's text grows with its size as the pixel font's does (about 0.55 em a letter), measured from the
 * live site: nine letters fit at 11 px, eleven need less than 10.
 */
function headerName(name: string, box = 59): HTMLElement {
  const el = document.createElement("b");
  el.style.fontSize = "18px";
  el.append(document.createTextNode(name));
  document.body.append(el);
  const size = () => parseFloat(el.style.fontSize || "18");
  const letters = () => (el.firstChild?.nodeValue ?? "").length;
  const wordsWhole = () => el.style.overflowWrap === "normal";
  Object.defineProperty(el, "clientWidth", { get: () => box });
  Object.defineProperty(el, "clientHeight", { get: () => 40 });
  // a word wider than the box overflows it while words are kept whole; broken, it wraps onto the second line
  Object.defineProperty(el, "scrollWidth", {
    get: () => (wordsWhole() ? Math.ceil(letters() * 0.55 * size()) : box),
  });
  Object.defineProperty(el, "scrollHeight", {
    get: () => (letters() * 0.55 * size() > 2 * box ? 60 : 40),
  });
  return el;
}

describe("a one-word name kept whole as small as it may go before it breaks (P7)", () => {
  it("a nine-letter name is drawn whole at 11 px, not broken at 14", () => {
    const el = headerName("Momobalon");
    fitName(el, null);
    expect(el.style.fontSize).toBe(`${WHOLE_MIN_PX}px`);
    expect(el.style.overflowWrap, "its word can never be broken").toBe("normal");
    expect(el.firstChild?.nodeValue).toBe("Momobalon");
  });
  it("an eleven-letter name, too wide at any whole size, is drawn at the heading floor and may break, as before", () => {
    const el = headerName("Momobaloney");
    fitName(el, null);
    expect(el.style.fontSize).toBe(`${NAME_MIN_PX}px`);
  });
  it("a name that fits keeps its own size", () => {
    const el = headerName("Momo");
    fitName(el, null);
    expect(el.style.fontSize).toBe("");
  });
});
