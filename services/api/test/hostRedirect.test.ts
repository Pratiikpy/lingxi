/** knole.me and www.knole.me are sent on to lingxi.knole.me with their path and query; the game's own host is served. */
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { withHostRedirect } from "../src/hostRedirect";

const app = () => {
  const a = withHostRedirect(new Hono());
  a.get("*", (c) => c.text("the game"));
  return a;
};

describe("the short name goes on to the game", () => {
  it("sends knole.me and www.knole.me on, path and query kept, and serves the game's own host", async () => {
    for (const host of ["knole.me", "www.knole.me", "KNOLE.ME:443"]) {
      const r = await app().request("https://knole.me/verify.html?x=1#village", { headers: { host } });
      expect(r.status, host).toBe(301);
      expect(r.headers.get("location"), host).toBe("https://lingxi.knole.me/verify.html?x=1");
    }
    const own = await app().request("https://lingxi.knole.me/play.html", { headers: { host: "lingxi.knole.me" } });
    expect(own.status).toBe(200);
    expect(await own.text()).toBe("the game");
  });
});
