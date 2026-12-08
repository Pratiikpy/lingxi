/**
 * X Layer's refusals said in words a player can act on (P7: out of chain.ts): the registry's custom errors and the
 * Breeder's, read from the revert wherever viem put it.
 */
import {
  petRegistryAbi,
  refusesTokens,
  LineMismatchError,
  RevertedOnChain,
  StillPending,
  revertName,
  founderRefusal,
} from "@lingxi/chain";
import { firstLine } from "./errorText";

/** The wallet's own "no" (EIP-1193 code 4001 and the words wallets use for it): said as nothing signed (HB7-3). */
export const REJECTED = /User rejected|User denied|rejected the request|denied transaction/i;

/** The registry's refusals the chain panel explains, by the contract's own error name (A19). */
export const REGISTRY_REFUSALS: Record<string, string> = {
  DayNotAfter: "alreadySaved",
  NotKeeper: "notKeeping",
  SittingTooLong: "badDays",
};

/**
 * What the chain panel says about a failed write: the contract's own reason when it gave one (read from the decoded
 * error, never from the message's first line, which is viem's "The contract function ... reverted."), else that
 * first line.
 */
export function chainReason(e: unknown): string {
  if (refusesTokens(e)) return "cannotReceive";
  if (e instanceof LineMismatchError) return "notThisPet";
  // sent, mined and turned down: its network fee was spent, so the panel must not say nothing was charged (A22)
  if (e instanceof RevertedOnChain) return "revertedOnChain";
  // sent and still not confirmed after it was followed: it may yet go through, so never "nothing changed" (HB8-18)
  if (e instanceof StillPending) return "sentStill";
  // a founder egg's own refusal (plan 47 A3): the founder screens say it in their words (founderWords.ts)
  const founder = founderRefusal(e);
  if (founder) return `founder.${founder}`;
  const refused = revertName(e, petRegistryAbi);
  return (refused && REGISTRY_REFUSALS[refused]) || firstLine(e);
}

/** The Breeder's refusals the Family screen explains, by the contract's own error name (A19). */
export const BREED_REFUSALS: Record<string, string> = {
  NotAdult: "notAdultOnChain",
  TooSoon: "tooSoon",
  NoConsent: "noConsent",
  TooManyChildren: "tooManyChildren",
  FeeMoved: "feeMoved",
  NotYours: "notYours",
};
