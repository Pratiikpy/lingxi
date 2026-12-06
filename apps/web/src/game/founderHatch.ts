/**
 * Hatching a pet from a founder egg (plan 47 A3) as the game's keep hatches any pet (registry.ts `hatchOnChain`): the
 * line checked against the state before the wallet opens, the line's starter brain, the transaction remembered the
 * moment it is sent (so a slow one is never sent twice, A30), and the pet's id read from the registry's own mined event.
 * FounderEggs burns the egg and records its number in the same transaction. Like every founder call it carries the
 * game's own gas limit (O18, HB7-1).
 */
import {
  type Address,
  type Hex,
  type PublicClient,
  type WalletClient,
  WaitForTransactionReceiptTimeoutError,
} from "viem";
import {
  type Deployment,
  type FounderDeployment,
  LOOK_LINES,
  LineMismatchError,
  RECEIPT_TIMEOUT_MS,
  RevertedOnChain,
  StillPending,
  founderEggsAbi,
  gasLimited,
  hatchedPetIdFrom,
  lineOfState,
} from "@lingxi/chain";

export async function hatchFromEgg(
  pub: PublicClient,
  wallet: WalletClient,
  d: Deployment,
  egg: bigint,
  line: (typeof LOOK_LINES)[number],
  initialState: bigint,
  onSent: (tx: Hex) => void,
): Promise<{ petId: bigint; tx: Hex }> {
  const eggs = (d as FounderDeployment).founderEggs;
  if (!eggs) throw new Error("founder eggs are not deployed");
  const account = wallet.account;
  if (!account) throw new Error("wallet has no account");
  const index = LOOK_LINES.indexOf(line);
  if (index < 0) throw new Error(`unknown line ${line}`);
  if (lineOfState(initialState) !== index)
    throw new LineMismatchError(line, LOOK_LINES[lineOfState(initialState)] ?? String(lineOfState(initialState)));
  const starter = d.circuits[line];
  if (!starter) throw new Error(`the deployment record has no starter circuit for the ${line} line`);
  const { request } = await pub.simulateContract({
    address: eggs as Address,
    abi: founderEggsAbi,
    functionName: "hatch",
    args: [egg, index, d.processor, BigInt(starter.id), initialState],
    account,
  });
  // the game's own gas limit, as for every founder call (O18): a wallet that estimates elsewhere proposed 46,079 for a
  // hatch that uses about 208,000, and the hatch ran out of gas on chain with its fee spent (HB7-1)
  const tx = await wallet.writeContract(await gasLimited(pub, request));
  onSent(tx);
  let r;
  try {
    r = await pub.waitForTransactionReceipt({ hash: tx, timeout: RECEIPT_TIMEOUT_MS });
  } catch (e) {
    if (e instanceof WaitForTransactionReceiptTimeoutError) throw new StillPending("hatch", tx);
    throw e;
  }
  if (r.status !== "success") throw new RevertedOnChain("hatch", r.transactionHash);
  return { petId: hatchedPetIdFrom(r, d.registry, account.address), tx };
}
