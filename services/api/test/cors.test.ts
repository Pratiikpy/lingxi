import { describe, expect, it } from "vitest";
import { createApp } from "../src/server";

const from = (origin: string) => ({ headers: { Origin: origin } });

describe("which origins may read which routes", () => {
  const app = createApp(null);

  it("lets any page read a pet's public history and published log (the on-chain copy has no server of its own)", async () => {
    for (const path of ["/api/pets/1/history", "/api/pets/1/log"]) {
      const res = await app.request(path, from("https://1-2-419.tapekit.org"));
      expect(res.headers.get("access-control-allow-origin"), path).toBe("*");
    }
  });

  it("keeps the game's own routes to the game's pages", async () => {
    const res = await app.request("/api/health", from("https://elsewhere.example"));
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("never opens writes to every origin", async () => {
    const res = await app.request("/api/pets/1/history", { method: "POST", ...from("https://elsewhere.example") });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("a heavy read refused as busy (HB2-1)", () => {
  it("still names the game's own origin, so the game's page can read that it was busy", async () => {
    const app = createApp(null);
    let last: Response | null = null;
    // the founders' wall is limited to 30 reads a minute for each caller (readLimits.ts): the 31st is refused
    for (let i = 0; i < 31; i++) last = await app.request("/api/founders", from("http://localhost:5199"));
    expect(await last!.json()).toMatchObject({ ok: false, reason: "busy" });
    expect(last!.headers.get("access-control-allow-origin")).toBe("http://localhost:5199");
  });
});
