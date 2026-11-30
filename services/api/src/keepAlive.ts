/**
 * How long the server keeps an idle connection open. The world reaches the server only through the Cloudflare tunnel,
 * which keeps its connections to the origin open for 90 seconds when idle (cloudflared's originRequest keepAliveTimeout).
 * Node closes an idle connection after 5 seconds by default, so the tunnel would now and then send a request down a
 * connection the server had just closed: the request is reset, and the player sees a 502 (seen on /api/rpc in play).
 * The server therefore outwaits the tunnel, and the time it allows for a request's headers is longer still, as Node
 * requires.
 */
import type { Server } from "node:http";

/** Comfortably past the tunnel's 90 s, so the tunnel always closes an idle connection first. */
export const KEEP_ALIVE_MS = 120_000;
/** Longer than the keep-alive, or Node may drop a reused connection while its headers arrive. */
export const HEADERS_TIMEOUT_MS = KEEP_ALIVE_MS + 5_000;

export function outwaitTheTunnel(server: Pick<Server, "keepAliveTimeout" | "headersTimeout">): void {
  server.keepAliveTimeout = KEEP_ALIVE_MS;
  server.headersTimeout = HEADERS_TIMEOUT_MS;
}
