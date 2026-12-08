/**
 * What a season-pass or keepsake screen says went wrong (plan 47 A4, A5): the contract's own refusal first (decoded by
 * packages/chain's `passRefusal` and `keepsakeRefusal`), then the wallet's (none, the wrong network, a refused
 * signature, too little OKB). Kept apart from passes.ts and keepsakes.ts so the words can be checked without the game.
 */
import {
  CancelledInWallet,
  type KeepsakeRefusal,
  type PassRefusal,
  RevertedOnChain,
  StillPending,
  keepsakeRefusal,
  passRefusal,
} from "@lingxi/chain";
import { errorText } from "./errorText";

/** Every reason a pass or keepsake screen gives for something that did not happen. */
export type PaidProblem =
  | PassRefusal
  | KeepsakeRefusal
  | "noWallet"
  | "wrongNetwork"
  | "rejected"
  | "notEnoughOkb"
  | "unread"
  | "badAddress"
  | "deviceKept"
  | "otherWallet"
  | "cannotReceive"
  | "revertedOnChain"
  | "cancelledInWallet"
  | "stillPending"
  | "failed";

const OWN = ["unread", "badAddress", "deviceKept", "otherWallet", "cannotReceive"] as const;

function walletProblem(e: unknown): PaidProblem {
  // mined and turned down: its network fee was spent, so the screen must not say nothing changed (O18, A22)
  if (e instanceof RevertedOnChain) return "revertedOnChain";
  // cancelled in the wallet after it was signed: never bought, and said so (HB7-4)
  if (e instanceof CancelledInWallet) return "cancelledInWallet";
  // sent and not confirmed yet: it may well have gone through, so never "nothing changed" (HB8-18)
  if (e instanceof StillPending) return "stillPending";
  const m = errorText(e);
  if (m === "noWallet" || m === "noAccount") return "noWallet";
  if (m === "notEnoughOkb" || /insufficient funds|exceeds the balance/i.test(m)) return "notEnoughOkb";
  if (/User rejected|User denied|rejected the request|denied transaction|cancel/i.test(m)) return "rejected";
  if (/chain mismatch|does not match the target chain|wrong network|switch.*chain|Unrecognized chain/i.test(m))
    return "wrongNetwork";
  if ((OWN as readonly string[]).includes(m)) return m as PaidProblem;
  return "failed";
}

/** What went wrong buying a pass, from whatever was thrown. */
export function passProblem(e: unknown): PaidProblem {
  return passRefusal(e) ?? walletProblem(e);
}

/** What went wrong making a keepsake, from whatever was thrown. */
export function keepsakeProblem(e: unknown): PaidProblem {
  return keepsakeRefusal(e) ?? walletProblem(e);
}
