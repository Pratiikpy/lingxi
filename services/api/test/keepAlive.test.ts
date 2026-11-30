/**
 * The server outwaits the Cloudflare tunnel's idle connections (keepAlive.ts). A real server is started and reached
 * twice on one kept-alive connection with a pause longer than Node's default 5 seconds between: with the settings the
 * second request is answered on the same socket; and the settings themselves stay past the tunnel's 90 seconds.
 */
import { request, Agent, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { HEADERS_TIMEOUT_MS, KEEP_ALIVE_MS, outwaitTheTunnel } from "../src/keepAlive";

const TUNNEL_IDLE_MS = 90_000;

describe("keep-alive against the tunnel", () => {
  it("keeps an idle connection longer than the tunnel does, and allows headers longer still", () => {
    expect(KEEP_ALIVE_MS).toBeGreaterThan(TUNNEL_IDLE_MS);
    expect(HEADERS_TIMEOUT_MS).toBeGreaterThan(KEEP_ALIVE_MS);
    const server = createServer();
    outwaitTheTunnel(server);
    expect(server.keepAliveTimeout).toBe(KEEP_ALIVE_MS);
    expect(server.headersTimeout).toBe(HEADERS_TIMEOUT_MS);
  });

  it("answers a second request on the same connection after an idle pause past Node's default", async () => {
    const server = createServer((_, res) => res.end("ok"));
    outwaitTheTunnel(server);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const { port } = server.address() as AddressInfo;
    const agent = new Agent({ keepAlive: true, maxSockets: 1 });
    const get = () =>
      new Promise<{ body: string; socket: unknown }>((done, fail) => {
        const req = request({ host: "127.0.0.1", port, path: "/", agent }, (res) => {
          let body = "";
          res.on("data", (d) => (body += d));
          res.on("end", () => done({ body, socket: req.socket }));
        });
        req.on("error", fail);
        req.end();
      });
    const first = await get();
    await new Promise((r) => setTimeout(r, 6_500));
    const second = await get();
    expect(second.body).toBe("ok");
    expect(second.socket, "the same kept-alive connection").toBe(first.socket);
    agent.destroy();
    await new Promise((r) => server.close(r));
  }, 20_000);
});
