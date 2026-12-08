/** The server's fork tests talk to their fork as the chain package's do: one rule for both (P7c, see its forkRpc.ts). */
export { FORK_TIMEOUT_MS, forkHttp } from "../../../packages/chain/test/forkRpc";

/**
 * The agent read of a pet as a client makes it on a fork: the server answers 503 "chainSlow" when X Layer has not
 * answered within its deadline (PET_READ_DEADLINE_MS) and keeps reading, so the client asks again. A fresh fork reads
 * each contract's state from mainnet on first touch, which on CI took past the deadline (run 47993561929, coverage):
 * the test now asks again as a client would, up to `tries` times, instead of taking the first slow answer as the read.
 */
export async function petViewSettled(
  view: () => Promise<{ status: number; body: unknown }>,
  tries = 10,
): Promise<{ status: number; body: unknown }> {
  let a = await view();
  for (let i = 1; i < tries && (a.body as { reason?: string }).reason === "chainSlow"; i++) a = await view();
  return a;
}
