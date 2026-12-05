/**
 * O18 (F10): the game's paid calls carry their own gas limit, estimated on the game's RPC with 30% headroom, so a
 * wallet's estimate made elsewhere cannot leave a purchase short of gas on chain.
 */
import { describe, expect, it } from "vitest";
import type { PublicClient } from "viem";
import { GAS_HEADROOM_PERCENT, gasLimited, withHeadroom } from "../src/gas";

describe("the game's own gas limit (O18)", () => {
  it("is the estimate and its headroom, rounded up", () => {
    expect(GAS_HEADROOM_PERCENT).toBe(30n);
    expect(withHeadroom(145_489n)).toBe(189_136n);
    expect(withHeadroom(100n)).toBe(130n);
    expect(withHeadroom(1n)).toBe(2n);
  });

  it("goes with the request, so the purchase Rabby under-estimated at 42,920 carries enough", async () => {
    const pub = { estimateContractGas: async () => 145_489n } as unknown as PublicClient;
    const req = { address: "0x1", functionName: "buy" };
    const sent = await gasLimited(pub, req);
    expect(sent.gas).toBe(189_136n);
    expect(sent.gas! > 145_489n && sent.gas! > 42_920n).toBe(true);
    expect(sent).toMatchObject(req);
  });

  it("leaves the request to the wallet when the game's RPC gives no estimate", async () => {
    const pub = {
      estimateContractGas: async () => Promise.reject(new Error("fetch failed")),
    } as unknown as PublicClient;
    const req = { address: "0x1", functionName: "buy" };
    expect(await gasLimited(pub, req)).toEqual(req);
  });
});
