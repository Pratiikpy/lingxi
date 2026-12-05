/**
 * O18 (finding F10): a wallet that estimates gas on its own server can propose a limit too low for the call (Rabby
 * proposed 42,920 for a founder purchase needing 145,489), the transaction runs out of gas on chain, and the player pays
 * a network fee for nothing. The game's paid calls carry their own limit: estimated on the game's RPC, against the same
 * state the simulation just passed on, with 30% headroom. A wallet may still show and change it; it is never left to a
 * guess made elsewhere.
 */
import type { PublicClient } from "viem";

/** The share added to the estimate, in percent. */
export const GAS_HEADROOM_PERCENT = 30n;

/** The limit to send with a call the game estimated at `estimate`: the estimate and its headroom, rounded up. */
export const withHeadroom = (estimate: bigint): bigint => (estimate * (100n + GAS_HEADROOM_PERCENT) + 99n) / 100n;

/**
 * `request` (as a simulation returned it) with the game's own gas limit. When the estimate cannot be had, the request
 * goes as it was and the wallet estimates, as before: the simulation already showed the call would go through.
 */
export async function gasLimited<R extends object>(pub: PublicClient, request: R): Promise<R & { gas?: bigint }> {
  try {
    const estimate = await pub.estimateContractGas(request as never);
    return { ...request, gas: withHeadroom(estimate) };
  } catch {
    // no estimate from the game's RPC: the wallet's own estimate is used, which is the old behaviour, not a failure
    return request;
  }
}
