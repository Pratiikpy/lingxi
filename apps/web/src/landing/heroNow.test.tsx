// @vitest-environment node
/**
 * B3: the landing's first screen says what is happening now: the town teaching Sprout this week (with the live board's
 * count once it is read) and the miner's lamp, each a link, in both languages and in the page the build writes.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HeroNow } from "./LandingApp";

const draw = (lang: "en" | "zh", week: { proposals: number; votes: number; phase: string } | null) =>
  renderToStaticMarkup(createElement(HeroNow, { lang, week }));

describe("the hero's now lines (B3)", () => {
  it("name the village pet and the lamp, and link to the game and to the holders' section", () => {
    const html = draw("en", null);
    expect(html).toContain("teaching Sprout, the village pet");
    expect(html).toContain("miner&#x27;s lamp");
    expect(html).toContain('href="play.html"');
    expect(html).toContain('href="#holders"');
  });

  it("add the live board's count when it is read, in the reader's language", () => {
    expect(draw("en", { proposals: 3, votes: 1, phase: "vote" })).toContain("<b>3 proposals, 1 vote</b>");
    expect(draw("en", { proposals: 1, votes: 0, phase: "propose" })).toContain("<b>1 proposal, 0 votes</b>");
    expect(draw("zh", { proposals: 3, votes: 9, phase: "vote" })).toContain("<b>3 条提议，9 票</b>");
  });

  it("say no count at all while the board is unread or cannot be read", () => {
    expect(draw("en", null)).not.toContain("<b>");
    expect(draw("zh", null)).toContain("本周全镇一起在教村宠小苗");
  });

  it("are in the page the build writes, in both languages", async () => {
    const { render } = await import("./prerender");
    expect(render("en")).toContain('class="l-now"');
    expect(render("zh")).toContain("矿工灯");
  });
});
