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
