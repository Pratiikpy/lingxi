/**
 * HB4-8 (X05, Half B batch 4, journey 37 with Rabby on the fork): a red packet turned down in the wallet read "Didn't
 * send: User rejected the request." (the wallet's own English, in Chinese too). Turned down, it is said as every paid
 * screen says it, in the player's language; and since the packet's USDT may have been allowed a step before, that the
 * allowance stays for the next packet. Anything else keeps its first line, as before.
 */
import { REJECTED } from "../game/chainRefusals";
import { zhText } from "../i18n/spaced";

export function packetFailure(message: string, lang: "en" | "zh"): string {
  if (REJECTED.test(message))
    return lang === "zh"
      ? "没有签名，所以红包没有发出，USDT 还在你的钱包里。如果你已经先授权了 USDT，这个授权会保留，下次发红包直接用它。"
      : "Nothing was signed, so the packet wasn't sent and its USDT is still in your wallet. If you had already allowed the USDT, that allowance stays for the next packet.";
  const first = message.split("\n")[0] ?? "";
  return lang === "zh" ? zhText`没发出去：${first}` : `Didn't send: ${first}`;
}
