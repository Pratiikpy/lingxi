/**
 * P47-1 (found on a fork, 2026-12-05): a wallet carrying EIP-7702 code whose delegate rejects tokens reverts a safe mint
 * with data no contract here names, so the pass, keepsake and founder screens could only say "it didn't go through".
 * A simulated mint that reverts unexplained, to an address that runs code, is now reported as `cannotReceive`.
 */
import { describe, expect, it } from "vitest";
import {
  ContractFunctionExecutionError,
  ContractFunctionRevertedError,
  encodeErrorResult,
  type Address,
  type Hex,
} from "viem";
import { receiverRefused, simulatedFor } from "../src/receive";
import { seasonPassAbi } from "../src/seasonPassAbi";

const TO = "0x0000000000000000000000000000000000007702" as Address;
const chainWith = (code: Hex | undefined) => ({ getCode: async () => code });
const reverted = (data: Hex) =>
  new ContractFunctionExecutionError(
    new ContractFunctionRevertedError({ abi: seasonPassAbi, data, functionName: "buy" }),
    { abi: seasonPassAbi, functionName: "buy", args: [0n, TO, 0n] },
  );

describe("a mint refused by its receiver (P47-1)", () => {
  it("is the receiver when the revert is unexplained and the address runs code", async () => {
    expect(await receiverRefused(chainWith("0xef0100aa"), TO, reverted("0xdeadbeef"), seasonPassAbi)).toBe(true);
  });
  it("is not the receiver when the address runs no code", async () => {
    expect(await receiverRefused(chainWith("0x"), TO, reverted("0xdeadbeef"), seasonPassAbi)).toBe(false);
    expect(await receiverRefused(chainWith(undefined), TO, reverted("0xdeadbeef"), seasonPassAbi)).toBe(false);
  });
  it("is not the receiver when the contract names its own refusal", async () => {
    const own = seasonPassAbi.find((x) => x.type === "error" && x.inputs.length === 0);
    expect(own).toBeDefined();
    const sel = encodeErrorResult({ abi: seasonPassAbi, errorName: (own as { name: string }).name } as never);
    expect(await receiverRefused(chainWith("0xef0100aa"), TO, reverted(sel), seasonPassAbi)).toBe(false);
  });
  it("is not the receiver for an error that is not a revert", async () => {
    expect(await receiverRefused(chainWith("0xef0100aa"), TO, new Error("fetch failed"), seasonPassAbi)).toBe(false);
  });
  it("throws cannotReceive from the simulation, and passes anything else through", async () => {
    await expect(
      simulatedFor(chainWith("0xef0100aa"), TO, seasonPassAbi, () => Promise.reject(reverted("0xdeadbeef"))),
    ).rejects.toThrow("cannotReceive");
    await expect(
      simulatedFor(chainWith("0x"), TO, seasonPassAbi, () => Promise.reject(reverted("0xdeadbeef"))),
    ).rejects.toThrow(ContractFunctionExecutionError);
    expect(await simulatedFor(chainWith("0xef0100aa"), TO, seasonPassAbi, async () => 7)).toBe(7);
  });
});
