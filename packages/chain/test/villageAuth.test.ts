/**
 * Row V (BUILD-STATUS 399): a proposal or a vote is signed by the voter's key (made in the browser, no funds), and a
 * vote for a pet kept on X Layer may also carry its keeper's signature. The server recovers both signers and refuses
 * anything tampered with, malformed or stale; nonces it has seen are its own to refuse.
 */
import { describe, expect, it } from "vitest";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { addKeeper, checkVillage, signVillage } from "../src/villageAuth";

const voter = privateKeyToAccount(generatePrivateKey());
const keeper = privateKeyToAccount(generatePrivateKey());
const NOW = 1_800_000_000_000;

describe("a signed village request", () => {
  it("is checked: the voter's address is recovered from the exact request", async () => {
    const s = await signVillage(voter, "vote", 2917, { proposal: "a" }, NOW);
    expect(await checkVillage(s, NOW + 5_000)).toEqual({ ok: true, voter: voter.address, keeper: null });
  });

  it("refuses a request changed after signing: another proposal, another week, another kind", async () => {
    const s = await signVillage(voter, "vote", 2917, { proposal: "a" }, NOW);
    expect(await checkVillage({ ...s, payload: JSON.stringify({ proposal: "b" }) }, NOW)).toEqual({
      ok: false,
      reason: "badSignature",
    });
    expect(await checkVillage({ ...s, week: 2918 }, NOW)).toEqual({ ok: false, reason: "badSignature" });
    expect(await checkVillage({ ...s, kind: "propose" }, NOW)).toEqual({ ok: false, reason: "badSignature" });
  });

  it("refuses one older than ten minutes or from the future", async () => {
    const s = await signVillage(voter, "vote", 2917, { proposal: "a" }, NOW);
    expect(await checkVillage(s, NOW + 10 * 60_000 + 1_000)).toEqual({ ok: false, reason: "expired" });
    expect(await checkVillage(s, NOW - 120_000)).toEqual({ ok: false, reason: "expired" });
  });

  it("refuses one that is not shaped as a signed request at all", async () => {
    expect(await checkVillage(null, NOW)).toEqual({ ok: false, reason: "malformed" });
    expect(await checkVillage({ kind: "vote", week: "x" }, NOW)).toEqual({ ok: false, reason: "malformed" });
    const s = await signVillage(voter, "vote", 2917, { proposal: "a" }, NOW);
    expect(await checkVillage({ ...s, auth: { ...s.auth, signature: "0x1234" } }, NOW)).toEqual({
      ok: false,
      reason: "badSignature",
    });
    expect(await checkVillage({ ...s, kind: "steal" }, NOW)).toEqual({ ok: false, reason: "malformed" });
  });

  it("a keeper's second signature is recovered for a verified vote, and must cover the same request", async () => {
    const s = await signVillage(voter, "vote", 2917, { proposal: "a", petId: "4" }, NOW);
    const v = await addKeeper(keeper, s);
    expect(await checkVillage(v, NOW)).toEqual({ ok: true, voter: voter.address, keeper: keeper.address });
    const other = await signVillage(voter, "vote", 2917, { proposal: "b", petId: "4" }, NOW);
    const stolen = { ...other, keeper: v.keeper };
    expect(await checkVillage(stolen, NOW)).toEqual({ ok: false, reason: "badKeeper" });
  });
});
