/**
 * knole.me, the short name, is the game's own address too: a request for it (or www.knole.me) is sent on to
 * lingxi.knole.me with the same path and query, permanently. Registered first, before any limit or route reads it.
 */
import type { Hono } from "hono";

/** The hosts sent on, lower-case and without a port. */
export const SHORT_HOSTS = new Set(["knole.me", "www.knole.me"]);
export const GAME_ORIGIN = "https://lingxi.knole.me";

export function withHostRedirect(app: Hono): Hono {
  app.use("*", async (c, next) => {
    const host = (c.req.header("host") ?? "").toLowerCase().replace(/:\d+$/, "");
    if (!SHORT_HOSTS.has(host)) return next();
    const u = new URL(c.req.url);
    return c.redirect(`${GAME_ORIGIN}${u.pathname}${u.search}`, 301);
  });
  return app;
}
