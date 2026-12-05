/**
 * HB1-4: the MCP door's rate limit was a 429 carrying JSON-RPC -32603 ("internal error") and "try again later", with no
 * Retry-After, though its window is an hour: a client read the server's own fault and could not tell how long to wait.
 * It now answers -32000 (a server-defined error, as JSON-RPC keeps that range), the wait in the error's data, and the
 * same wait in Retry-After, as the REST doors and TAP-13's RATE_LIMITED do.
 */
import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { withMcp } from "../src/mcp";
import { RateLimiter } from "../src/limit";

describe("the MCP door's rate limit (HB1-4)", () => {
  it("answers 429 with -32000, Retry-After and the wait in seconds, the time the window really frees", async () => {
    const app = withMcp(new Hono(), { limiter: new RateLimiter(3, 3_600_000) });
    const call = () =>
      app.request("/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
      });
    for (let i = 0; i < 3; i++) expect((await call()).status).toBe(200);
    const res = await call();
    expect(res.status).toBe(429);
    const body = (await res.json()) as { error: { code: number; message: string; data: { retryAfterS: number } } };
    expect(body.error.code).toBe(-32000);
    // the three calls were made now, so the hour's window frees in about an hour, not in a minute
    expect(body.error.data.retryAfterS).toBeGreaterThan(3_300);
    expect(body.error.data.retryAfterS).toBeLessThanOrEqual(3_600);
    expect(res.headers.get("retry-after")).toBe(String(body.error.data.retryAfterS));
    expect(body.error.message).toBe(
      `too many requests from this address; try again in ${body.error.data.retryAfterS} s`,
    );
  });
});

describe("how long a refused caller waits (HB1-4)", () => {
  const W = 16_000;
  it("is 0 for a caller with room, and until enough of its oldest calls leave the window", () => {
    const l = new RateLimiter(2, W);
    expect(l.retryAfterMs("198.51.100.1", 0)).toBe(0);
    l.take("198.51.100.1", 0);
    l.take("198.51.100.1", 5_000);
    expect(l.take("198.51.100.1", 6_000)).toBe(false);
    // the call made in the first sixteenth leaves when the window starts after it: at 16 s
    expect(l.retryAfterMs("198.51.100.1", 6_000)).toBe(10_000);
    expect(l.take("198.51.100.1", 15_999)).toBe(false);
    expect(l.take("198.51.100.1", 16_000)).toBe(true);
  });

  it("holds an IPv6 caller to its /48's share too", () => {
    const l = new RateLimiter(1, W);
    // four /64s of one /48 fill its share of 1 x 4
    for (const n of [1, 2, 3, 4]) expect(l.take(`2001:db8:1:${n}::/64`, 1_000)).toBe(true);
    expect(l.take("2001:db8:1:5::/64", 2_000)).toBe(false);
    expect(l.retryAfterMs("2001:db8:1:5::/64", 2_000)).toBe(15_000);
  });
});
