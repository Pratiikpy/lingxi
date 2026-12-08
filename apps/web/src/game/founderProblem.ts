/**
 * What a founder screen says went wrong (plan 47 A3): the contract's own refusal first (decoded by packages/chain's
 * `founderRefusal`), then the wallet's (none, the wrong network, a refused signature, too little OKB). Kept apart from
 * founders.ts so the words can be checked without the game.
 */
import { CancelledInWallet, type FounderRefusal, RevertedOnChain, StillPending, founderRefusal } from "@lingxi/chain";
import { errorText } from "./errorText";

/** Every reason a founder screen gives for something that did not happen, chain refusals and wallet ones alike. */
export type FounderProblem =
  | FounderRefusal
  | "noWallet"
  | "wrongNetwork"
  | "rejected"
  | "notEnoughOkb"
  | "unread"
  | "noHolderWay"
  | "deviceKept"
  | "otherWallet"
  | "cannotReceive"
  | "revertedOnChain"
  | "cancelledInWallet"
  | "stillPending"
  | "failed";

/** What went wrong, from whatever was thrown: the contract's own refusal first, then the wallet's. */
export function founderProblem(e: unknown): FounderProblem {
  const refused = founderRefusal(e);
  if (refused) return refused;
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
  if (m === "noHolderWay" || m === "deviceKept" || m === "otherWallet" || m === "unread" || m === "cannotReceive")
    return m;
  return "failed";
}
