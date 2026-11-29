/** R85: a DeWEB publish sends the pages last, so a publish that stops part way leaves the old build working. */
import { describe, expect, it } from "vitest";
import { uploadOrder } from "../scripts/lib/dewebPublish";

describe("the order a DeWEB publish sends files in (R85)", () => {
  // the build's manifest, in its own (path) order: two pages sort before the bundles they load
  const manifest = [
    ".well-known/tapeapi.json",
    "404.html",
    "agents.html",
    "art/icons/menu/map.png",
    "assets/PlayApp-DON55_SE.js",
    "assets/index-C_URSXZs.js",
    "build.json",
    "index.html",
    "play.html",
    "verify.html",
  ].map((path) => ({ path }));

  it("sends every page after every file a page loads", () => {
    const order = uploadOrder(manifest).map((f) => f.path);
    const lastOther = Math.max(...order.map((p, i) => (p.endsWith(".html") ? -1 : i)));
    const firstPage = order.findIndex((p) => p.endsWith(".html"));
    expect(firstPage).toBeGreaterThan(lastOther);
  });

  it("keeps every file once, and keeps the manifest's order within each group", () => {
    const order = uploadOrder(manifest).map((f) => f.path);
    expect([...order].sort()).toEqual(manifest.map((f) => f.path).sort());
    expect(order.filter((p) => p.endsWith(".html"))).toEqual([
      "404.html",
      "agents.html",
      "index.html",
      "play.html",
      "verify.html",
    ]);
    expect(order.slice(0, 2)).toEqual([".well-known/tapeapi.json", "art/icons/menu/map.png"]);
  });

  it("the publish script sends in this order", async () => {
    const { readFileSync } = await import("node:fs");
    const script = readFileSync(new URL("../scripts/publish-deweb.ts", import.meta.url), "utf8");
    expect(script).toMatch(/for \(const f of uploadOrder\(manifest\.files\)\)/);
  });
});

describe("a removal whose answer was lost (R85)", () => {
  const zero = `0x${"0".repeat(64)}` as const;
  it("a removed or never-written path reads as gone", async () => {
    const { isGone } = await import("../scripts/lib/dewebPublish");
    // as X Layer answered on 2026-11-29 for the removed assets/Diary-chUeTLXh.js and for a path never written
    expect(isGone([0, "", zero, 0, 0n])).toBe(true);
  });
  it("a file still there does not", async () => {
    const { isGone } = await import("../scripts/lib/dewebPublish");
    expect(isGone([27_611, "text/html; charset=utf-8", `0x28b3${"0".repeat(60)}`, 1_795_922_559, 2n])).toBe(false);
    expect(isGone([0, "", `0x28b3${"0".repeat(60)}`, 1, 1n])).toBe(false);
  });
  it("the publish asks it before calling a failed removal a failure", async () => {
    const { readFileSync } = await import("node:fs");
    const script = readFileSync(new URL("../scripts/publish-deweb.ts", import.meta.url), "utf8");
    expect(script).toMatch(/if \(!isGone\(/);
  });
});

describe("the pages are sent only when the wallet holds their cost (R107)", () => {
  it("a wallet holding the pages' cost and a quarter more may send them; one that holds less stops before them", async () => {
    const { canAffordPages } = await import("../scripts/lib/dewebPublish");
    const cost = 1_000_000_000_000_000n;
    expect(canAffordPages(1_250_000_000_000_000n, cost)).toBe(true);
    expect(canAffordPages(1_249_999_999_999_999n, cost)).toBe(false);
    expect(canAffordPages(0n, 0n), "no page left to send").toBe(true);
  });

  it("the publish prices the pages before the first is sent, and stops there when the wallet is short", async () => {
    const { readFileSync } = await import("node:fs");
    const script = readFileSync(new URL("../scripts/publish-deweb.ts", import.meta.url), "utf8");
    const check = script.indexOf("await pagesWithinReach(");
    const firstPut = script.indexOf('functionName: "putFile"', script.indexOf("for (const f of uploadOrder("));
    expect(check, "the check is made").toBeGreaterThan(0);
    expect(check, "inside the upload loop, before any file of it is sent").toBeLessThan(firstPut);
    expect(script).toMatch(/if \(!canAffordPages\(/);
  });
});
