/**
 * HB7-1: the hatch from a founder egg carries the game's own gas limit, as the founder purchase and the crowning do
 * (O18). Played with Rabby on the fork it went with the wallet's own guess, 46,079, for a hatch that uses about
 * 208,000: it ran out of gas on chain and its fee was spent.
 */
import { describe, expect, it } from "vitest";
import type { Deployment } from "@lingxi/chain";
import type { PublicClient, WalletClient } from "viem";
import { hatchFromEgg } from "./founderHatch";

const ME = "0x9965507d1a55bcc2695c58ba16fb37d819b0a4dc";

describe("the hatch from a founder egg (HB7-1)", () => {
  it("is sent with the game's estimate and its headroom, not left to the wallet's guess", async () => {
    const sent: Array<{ gas?: bigint; functionName?: string }> = [];
    const pub = {
      simulateContract: async (r: object) => ({ request: { ...r } }),
      estimateContractGas: async () => 208_400n,
      waitForTransactionReceipt: async () => ({ status: "reverted", transactionHash: "0xab" }),
    } as unknown as PublicClient;
    const wallet = {
      account: { address: ME, type: "json-rpc" },
      writeContract: async (r: { gas?: bigint; functionName?: string }) => (sent.push(r), "0xab"),
    } as unknown as WalletClient;
    const d = {
      founderEggs: "0xede79d791a24ab4ec2f94004cccc07dcd994d7e9",
      processor: "0xf70d324da8c1c4cb0de3ff147e53e7e9db543c4e",
      registry: "0x0000000000000000000000000000000000000001",
      circuits: { gentle: { id: 1 }, bold: { id: 2 }, curious: { id: 3 } },
    } as unknown as Deployment;
    // a gentle pet's state: the line sits in bits 152-153 (registry.ts lineOfState)
    const state = 0n << 152n;
    await hatchFromEgg(pub, wallet, d, 1n, "gentle", state, () => {}).catch(() => {});
    expect(sent).toHaveLength(1);
    expect(sent[0]!.functionName).toBe("hatch");
    expect(sent[0]!.gas).toBe(270_920n);
  });
});
