// @vitest-environment node
/**
 * The landing's counts are the game's own. Every number the page states about the game (copy.ts, FACTS) is read here
 * from the data the game runs on, the contracts' royalty cap from their source, and each dressed pet is checked to
 * wear a whole set, so its caption (the set's name and title) is what the game would show. Every tile of "Everything
 * in it" and every header link leads to a section the page has, in both languages.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { completeSet } from "@lingxi/art";
import { CHARACTERS, DAILIES, DAILIES_PER_DAY, LANE, PIECES, ROOMS, STORY } from "@lingxi/world";
import { COPY, FACTS } from "./copy";
import { LOOKS } from "./LandingScenes";

const repo = join(import.meta.dirname, "..", "..", "..", "..");

describe("the landing's counts are the game's own", () => {
  it("rooms, story quests and their arcs, dailies, pieces to wear, residents and Builders' Lane", () => {
    expect({
      rooms: FACTS.rooms,
      quests: FACTS.quests,
      arcs: FACTS.arcs,
      dailies: FACTS.dailies,
      dailyPool: FACTS.dailyPool,
      pieces: FACTS.pieces,
      residents: FACTS.residents,
      lane: FACTS.lane,
    }).toEqual({
      rooms: Object.keys(ROOMS).length,
      quests: STORY.length,
      arcs: new Set(STORY.map((q) => q.arc)).size,
      dailies: DAILIES_PER_DAY,
      dailyPool: DAILIES.length,
      pieces: Object.keys(PIECES).length,
      residents: CHARACTERS.length,
      lane: LANE.length,
    });
  });

  it("every story quest is opened and closed in its giver's own lines", () => {
    const bare = STORY.filter((q) => !q.intro.length || !q.outro.length).map((q) => q.id);
    expect(bare, "story quests with no opening or no closing").toEqual([]);
  });

  it("the royalty cap is both outfit markets' own", () => {
    for (const file of ["OutfitMarket.sol", "OutfitMarketV2.sol"]) {
      const bps = /MAX_ROYALTY_BPS = (\d+);/.exec(readFileSync(join(repo, "contracts", "src", file), "utf8"))?.[1];
      expect(Number(bps) / 100, file).toBe(FACTS.royaltyPct);
    }
  });

  it("each dressed pet wears one whole set, a different one each", () => {
    const sets = LOOKS.map((l) => completeSet(l.outfit));
    expect(sets.every(Boolean), JSON.stringify(sets)).toBe(true);
    expect(new Set(sets).size).toBe(LOOKS.length);
  });
});

describe("every link to a part of the landing leads to one (both languages)", () => {
  it("the tiles of Everything in it and the header's links", async () => {
    const { render } = await import("./prerender");
    for (const lang of ["en", "zh"] as const) {
      const html = render(lang);
      const ids = new Set([...html.matchAll(/<section[^>]* id="([^"]+)"/g)].map((m) => m[1]));
      const links = [...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]!).filter((to) => to !== "top");
      expect(links.length, lang).toBeGreaterThanOrEqual(COPY[lang].tour.length + COPY[lang].nav.length);
      for (const to of links) expect(ids.has(to), `${lang}: #${to}`).toBe(true);
    }
  });
});
