/**
 * Row M, the miner's lamp (BUILD-STATUS 400): GET /api/lamp/:wallet, a wallet's lifetime FAB mined with FabX's
 * Proof-of-Design (the PoD contract's Claimed events on X Layer, indexed in podClaims.ts), its lamp level, its latest
 * claims and the block the index has read to. Open to any origin: every figure is a copy of events anyone can re-read.
 */
import type { Hono } from "hono";
import { fabText, lampLevel } from "@lingxi/game";
import { POD_MINING, type PodClaims } from "../podClaims";

/** Within this many blocks of the head the index counts as caught up (about ten minutes of X Layer). */
const CAUGHT_UP_BLOCKS = 600;

export function withLamp(app: Hono, claims: PodClaims): Hono {
  app.get("/api/lamp/:wallet", (c) => {
    c.header("access-control-allow-origin", "*");
    c.header("Cache-Control", "no-store");
    const wallet = c.req.param("wallet");
    if (!/^0x[0-9a-fA-F]{40}$/.test(wallet)) return c.json({ ok: false, reason: "invalid" }, 400);
    const w = claims.wallet(wallet);
    const status = claims.status();
    const total = BigInt(w?.total ?? "0");
    return c.json({
      ok: true,
      wallet: wallet.toLowerCase(),
      claimed: total.toString(),
      fab: fabText(total),
      level: lampLevel(total),
      claims: w?.count ?? 0,
      last: w?.last ?? [],
      contract: POD_MINING,
      readTo: status.readTo,
      caughtUp: status.head > 0 && status.head - status.readTo <= CAUGHT_UP_BLOCKS,
    });
  });
  return app;
}
