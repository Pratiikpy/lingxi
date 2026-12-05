/**
 * A13: an address that runs code refusing tokens. With EIP-7702 a wallet's own address can carry a contract's code;
 * when that code has no ERC-721 or ERC-1155 receiver, every safe mint or transfer to it reverts (OpenZeppelin 5 names
 * the error). The simulation run before any wallet prompt already reports it; this recognises it, from viem's decoded
 * error or from the raw selector a wallet passes back, so the game can say why instead of "it didn't go through".
 */

import { type Abi, type Address, type Hex, BaseError, ContractFunctionRevertedError } from "viem";
import { revertName } from "./reverts";

const REFUSALS = ["ERC721InvalidReceiver", "ERC1155InvalidReceiver"] as const;
/** their selectors, as a wallet that does not decode them shows them */
const SELECTORS = ["0x64a0ae92", "0x57f447ce"] as const;

/** Whether `e` says the receiving address refused the token. */
export function refusesTokens(e: unknown): boolean {
  if (e instanceof BaseError) {
    const revert = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError && revert.data?.errorName)
      return (REFUSALS as readonly string[]).includes(revert.data.errorName);
  }
  const text = e instanceof Error ? e.message : typeof e === "string" ? e : "";
  return [...REFUSALS, ...SELECTORS].some((s) => text.includes(s));
}

/**
 * A paid mint refused by its receiver (finding P47-1, 2026-12-05): an address carrying EIP-7702 code whose delegate
 * rejects tokens may revert with data no contract here names, so `refusesTokens` cannot see it. When a simulated mint
 * to `to` reverts, the contract's own refusals (`abi`) do not explain it, and `to` runs code, the honest answer is that
 * the receiving wallet does not take the token. Reads one thing from the chain (the code at `to`); signs nothing.
 */
export async function receiverRefused(
  pub: { getCode: (a: { address: Address }) => Promise<Hex | undefined> },
  to: Address,
  e: unknown,
  abi: Abi,
): Promise<boolean> {
  if (refusesTokens(e)) return true;
  if (revertName(e, abi)) return false;
  const reverted =
    e instanceof BaseError &&
    e.walk((x) => x instanceof ContractFunctionRevertedError) instanceof ContractFunctionRevertedError;
  if (!reverted) return false;
  // an unreadable chain is not evidence the receiver refused: the original error is rethrown by the caller
  const code = await pub.getCode({ address: to }).catch(() => undefined);
  return !!code && code !== "0x";
}

/** Runs a mint's simulation; when the receiver is what refused it, throws `cannotReceive` instead. */
export async function simulatedFor<T>(
  pub: { getCode: (a: { address: Address }) => Promise<Hex | undefined> },
  to: Address,
  abi: Abi,
  simulate: () => Promise<T>,
): Promise<T> {
  try {
    return await simulate();
  } catch (e) {
    if (await receiverRefused(pub, to, e, abi)) throw new Error("cannotReceive", { cause: e });
    throw e;
  }
}
