/**
 * O06 (plan 47 B4.6): the nonce book lives in memory, so after a restart it is empty and a signature used just before
 * the restart could be used again inside its five-minute window. The book now begins at the server's start, and a
 * request signed before it is refused as expired: across a restart no signature is ever used twice.
 */
import { describe, expect, it } from "vitest";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { signRelay } from "@lingxi/chain";
import { checkRelayAuth, createNonceBook } from "../src/relayGate";

const owner = privateKeyToAccount(generatePrivateKey());
const NOW = Date.UTC(2026, 11, 5, 12);
const body = "0x" + "ab".repeat(64);

describe("a signature across a restart (O06)", () => {
  it("is used once, and cannot be used again after the server restarts", async () => {
    const isKeeper = async () => true;
    const req = await signRelay(owner, "brain", "7", body, NOW);
    // the server that took it
    const before = { isKeeper, now: () => NOW + 1_000, nonces: createNonceBook(100_000, NOW - 60_000) };
    expect(await checkRelayAuth(req, before)).toMatchObject({ ok: true });
    expect(await checkRelayAuth(req, before)).toEqual({ ok: false, reason: "replayed" });
    // the same signed request, a minute later, to a server restarted in between: an empty book
    const after = { isKeeper, now: () => NOW + 60_000, nonces: createNonceBook(100_000, NOW + 30_000) };
    expect(await checkRelayAuth(req, after)).toEqual({ ok: false, reason: "expired" });
    // a request signed after the restart goes through
    const fresh = await signRelay(owner, "brain", "7", body, NOW + 45_000);
    expect(await checkRelayAuth(fresh, after)).toMatchObject({ ok: true });
  });
});
