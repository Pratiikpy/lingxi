// @vitest-environment node
/**
 * HB2-5 (Half B batch 2, the family tree at a founder whose name is not on X Layer): the chosen pet's heading read
 * "#4 #4" and its chip "#4" over "#4 · 0xf39F…2266": a pet with no name was given its number as a name, and the number
 * was said again beside it. A pet with no name is now called by its number once.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChosenTitle, chipLine } from "./TreeApp";

const count = (html: string, s: string) => html.split(s).length - 1;

describe("a pet's number on the family tree, said once (HB2-5)", () => {
  it("heads a pet with no name with its number alone", () => {
    const html = renderToStaticMarkup(createElement(ChosenTitle, { name: "", id: "4" }));
    expect(count(html, "#4")).toBe(1);
  });
  it("heads a named pet with its name, then its number", () => {
    const html = renderToStaticMarkup(createElement(ChosenTitle, { name: "Dawn", id: "4" }));
    expect(html).toContain("Dawn");
    expect(count(html, "#4")).toBe(1);
  });
  it("leaves the number off a chip's small line when the chip's title is the number", () => {
    expect(chipLine({ id: "4", owner: "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266" })).toBe("0xf39f…2266");
    expect(chipLine({ id: "4", name: "Dawn", owner: "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266" })).toBe(
      "#4 · 0xf39f…2266",
    );
    expect(chipLine({ id: "4", owner: null })).toBe("");
  });
});
