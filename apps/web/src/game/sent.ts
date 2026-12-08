/**
 * HB8-18: a write the game sent that X Layer has not confirmed yet. `paidReceipt` (packages/chain) looks for it for
 * three minutes and then throws StillPending, never a failure: the write may well have gone through, so no screen may
 * then say it "didn't go through", nor offer to send it again while it is still on its way. A screen that catches one
 * says so, stays busy while it is followed here for up to ten more minutes, and then says how it ended.
 */
import { RevertedOnChain, StillPending, paidReceipt } from "@lingxi/chain";
import type { Hex, TransactionReceipt } from "viem";
import { publicClient } from "./network";

/** How long a write that is not confirmed yet is followed after the screen has said so. */
export const FOLLOW_MS = 10 * 60_000;

type Lang = "en" | "zh";

/** The transaction of a write sent and not confirmed yet; null for any other error. */
export const sentTx = (e: unknown): string | null => (e instanceof StillPending ? e.tx : null);

/** Follows a sent write until X Layer confirms it: its receipt (gone through or turned down), or null when it is still
 * not confirmed. */
export async function followSent(tx: string, what: string): Promise<TransactionReceipt | null> {
  try {
    return await paidReceipt(publicClient, tx as Hex, what, { waitMs: FOLLOW_MS });
  } catch {
    return null;
  }
}

export const SENT_WORDS = {
  sent: [
    "It was sent to X Layer and isn't confirmed yet. Don't send it again: this says how it ended once X Layer confirms it.",
    "已经发到 X Layer，还没有确认。请不要再发一次：X Layer 确认后这里会告诉你结果。",
  ],
  confirmed: ["X Layer has confirmed it: it went through.", "X Layer 已经确认：成功了。"],
  reverted: [
    "It reached X Layer and was turned down there, so its network fee was spent; nothing else was taken.",
    "它到了 X Layer，但在那里被拒绝了，所以花掉了网络费，别的什么都没扣。",
  ],
  still: [
    "X Layer still hasn't confirmed it after ten minutes. It may yet go through: look in your wallet before sending it again.",
    "过了十分钟 X Layer 还没有确认。它仍可能成功：再发一次之前，请先在钱包里看看。",
  ],
} as const;

export const sentWords = (k: keyof typeof SENT_WORDS, lang: Lang): string => SENT_WORDS[k][lang === "zh" ? 1 : 0];

/**
 * For a screen's catch: when `e` is a write sent and not confirmed yet, say so, follow it (the caller is still busy, so
 * nothing can be sent again meanwhile), run `onConfirmed` once it went through, and say how it ended. Returns whether
 * it handled `e`; any other error is left to the screen's own words.
 */
export async function whileSent(
  e: unknown,
  say: (text: string) => void,
  lang: Lang,
  what: string,
  onConfirmed?: () => unknown,
): Promise<boolean> {
  const tx = sentTx(e);
  if (!tx) return false;
  say(sentWords("sent", lang));
  const r = await followSent(tx, what);
  if (r?.status === "success") {
    // the payment is confirmed on X Layer; a refresh after it that fails must not turn that into a failure, and the
    // screen reads the chain again on its own next look
    await Promise.resolve(onConfirmed?.()).catch(() => {});
    say(sentWords("confirmed", lang));
  } else say(sentWords(r ? "reverted" : "still", lang));
  return true;
}

/**
 * For a flow that goes on after its write (a chain store's save, sitter, tape-out): runs `write`, and when it is sent
 * and not confirmed yet, says so through `onSent` and follows it, the flow still busy. Once X Layer confirms it the flow
 * goes on with what `fromReceipt` reads from the receipt (`onConfirmed` first, to take the note back); turned down there
 * it is RevertedOnChain; still not confirmed, the StillPending stands, for the flow's catch to say so.
 */
export async function withFollow<T>(
  write: () => Promise<T>,
  o: {
    what: string;
    onSent: () => void;
    onConfirmed: () => void;
    fromReceipt: (r: TransactionReceipt) => T | Promise<T>;
  },
): Promise<T> {
  try {
    return await write();
  } catch (e) {
    const tx = sentTx(e);
    if (!tx) throw e;
    o.onSent();
    const r = await followSent(tx, o.what);
    if (!r) throw e;
    if (r.status !== "success") throw new RevertedOnChain(o.what, tx as Hex);
    o.onConfirmed();
    return await o.fromReceipt(r);
  }
}

/**
 * `withFollow`'s callbacks for a chain store's write that returns its transaction: the panel says "sentPending" while it
 * is followed (nothing, for a quiet automatic save) and takes it back once X Layer confirms it.
 */
export const following = (set: (p: { error: string | null }) => void, what: string, quiet = false) => ({
  what,
  onSent: () => set({ error: quiet ? null : "sentPending" }),
  onConfirmed: () => set({ error: null }),
  fromReceipt: (r: TransactionReceipt): Hex => r.transactionHash,
});
