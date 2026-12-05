/**
 * What the proof page shows of a pet's growing-up keepsakes (plan 47 A5, "How a player meets it" 4): each keepsake made
 * for it, its day, who made it and the transaction, found among Keepsakes' own Made events on X Layer.
 */
import { type Address, type Hex, type PublicClient, parseAbiItem } from "viem";
import type { KeepsakeDeployment } from "@lingxi/chain";

export interface KeepsakeProof {
  id: bigint;
  day: number;
  raiser: Address;
  tx: Hex;
}

const MADE = parseAbiItem(
  "event Made(uint256 indexed keepsake, uint256 indexed petId, uint16 indexed day, address raiser, uint256 paid)",
);

/** A pet's keepsakes, oldest first; null when the deployment has no keepsakes. */
export async function readKeepsakeProof(
  pc: PublicClient,
  d: KeepsakeDeployment,
  petId: bigint,
): Promise<KeepsakeProof[] | null> {
  if (!d.keepsakes) return null;
  const logs = await pc.getLogs({
    address: d.keepsakes as Address,
    event: MADE,
    args: { petId },
    fromBlock: BigInt(d.keepsakesBlock ?? 0),
    toBlock: "latest",
  });
  return logs.flatMap((l) =>
    l.args.keepsake !== undefined && l.args.raiser
      ? [{ id: l.args.keepsake, day: Number(l.args.day), raiser: l.args.raiser, tx: l.transactionHash }]
      : [],
  );
}
