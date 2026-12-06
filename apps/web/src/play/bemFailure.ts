/**
 * HB7-6 (X05): what a BEM screen (the item shop, Extras, adoption, the fashion market) says when a purchase did not go
 * through for a reason it has no words of its own for. A purchase turned down in the wallet is said as the paid screens
 * say it, in the player's language, never as the wallet's English ("That didn't go through: User rejected the
 * request."); and since these purchases may have had their exact BEM allowed a step before, it says that allowance
 * stays and the next Buy uses it without asking again. Anything else keeps its first line, as before.
 */
import { REJECTED } from "../game/chainRefusals";
import { zhText } from "../i18n/spaced";

export function bemFailure(message: string, lang: "en" | "zh"): string {
  const first = message.split("\n")[0] ?? "";
  if (REJECTED.test(message))
    return lang === "zh"
      ? "购买没有签名，所以什么都没买。如果你已经先授权了 BEM，这个授权正好够这个价钱，会一直保留，再买时直接用它，不用再授权。"
      : "The purchase wasn't signed, so nothing was bought. If you had already allowed the BEM, that allowance is for exactly this price and stays; buying again uses it with no second approval.";
  return lang === "zh" ? zhText`没有成功：${first}` : `That didn't go through: ${first}`;
}
