// @vitest-environment happy-dom
/**
 * CI-1: code is fetched ahead of the moment it runs (modulepreload fetches and parses, never runs): the room a first pet
 * hatches into, with the home's pictures, and the rest of the game; the build lists each group in play.html.
 */
import { afterEach, describe, expect, it } from "vitest";
import { aheadId, fetchAhead, forgetAhead } from "./codeAhead";

const preloads = () =>
  Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"]'), (l) => l.href);

function page(json: string, preloaded: string[] = []) {
  document.head.innerHTML = preloaded.map((f) => `<link rel="modulepreload" crossorigin href="./${f}">`).join("");
  document.body.innerHTML = `<script type="application/json" id="${aheadId("room")}">${json}</script>`;
}

afterEach(() => {
  forgetAhead();
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

describe("code fetched ahead of the moment it runs (CI-1)", () => {
  it("fetches each file of a group once, as a modulepreload, beside those the page already preloads", () => {
    page(
      JSON.stringify({ code: ["assets/RoomScene-a.js", "assets/shared-b.js", "assets/RoomScene-a.js"], pictures: [] }),
      ["assets/shared-b.js"],
    );
    fetchAhead("room");
    const hrefs = preloads();
    expect(hrefs.filter((h) => h.endsWith("/assets/RoomScene-a.js"))).toHaveLength(1);
    expect(
      hrefs.filter((h) => h.endsWith("/assets/shared-b.js")),
      "one already on the page is not added again",
    ).toHaveLength(1);
    const added = document.head.querySelector<HTMLLinkElement>('link[href$="RoomScene-a.js"]')!;
    // as Vite's loader writes its own, so its import later finds the file already here
    expect(added.crossOrigin).toBe("");
    expect(added.href).toBe(new URL("assets/RoomScene-a.js", document.baseURI).href);
    fetchAhead("room");
    expect(preloads(), "once per page").toHaveLength(2);
    fetchAhead("game");
    expect(preloads(), "a group the page does not list fetches nothing").toHaveLength(2);
  });

  it("fetches nothing on a page without the list, or with a list it cannot read", () => {
    fetchAhead("room");
    expect(preloads()).toEqual([]);
    forgetAhead();
    page("{not json");
    expect(() => fetchAhead("room")).not.toThrow();
    expect(preloads()).toEqual([]);
  });
});
