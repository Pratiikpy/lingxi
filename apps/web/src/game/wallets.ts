/**
 * HB7-8 (W12): which wallet the game asks, when a browser has more than one. Every wallet extension worth naming
 * announces itself by EIP-6963 (its name, icon and id, and its own provider), while `window.ethereum` is whichever
 * extension won the race to set it and `window.okxwallet` is OKX Wallet's alone. Before this the game asked
 * `window.okxwallet ?? window.ethereum` without a word: with OKX Wallet set up, a player who meant to pay with Rabby was
 * asked by OKX Wallet. Now:
 *   - one wallet announced: that one, as before;
 *   - two or more: the player is asked once which to use (WalletChoice draws the question), and the choice is kept;
 *   - none announced (an older extension): `window.okxwallet ?? window.ethereum`, as before.
 * Turning the question down is a wallet turned down: the paid screens say nothing was signed.
 */
import { create } from "zustand";

export interface Eip1193 {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
  on?: (event: string, listener: (value: unknown) => void) => void;
}

/** One wallet, as it announced itself (EIP-6963 `EIP6963ProviderDetail`). */
export interface Announced {
  info: { uuid: string; name: string; icon: string; rdns: string };
  provider: Eip1193;
}

/** The wallet chosen on this device, by its EIP-6963 id (`rdns`), kept across visits. */
export const WALLET_CHOICE_KEY = "lingxi.wallet.v1";

export const useWallets = create<{
  announced: Announced[];
  /** the question on screen: the wallets offered, and how it is answered */
  asking: { options: Announced[]; answer: (rdns: string | null) => void } | null;
}>(() => ({ announced: [], asking: null }));

let listening = false;
/** Starts listening for wallets announcing themselves, and asks them to; once per page. */
export function discoverWallets(): void {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("eip6963:announceProvider", (e: Event) => {
    const d = (e as CustomEvent<Announced>).detail;
    if (!d?.info?.rdns || typeof d.provider?.request !== "function") return;
    const was = useWallets.getState().announced;
    // a wallet announces again whenever asked: kept once, by its id
    if (was.some((w) => w.info.rdns === d.info.rdns)) return;
    useWallets.setState({ announced: [...was, { info: d.info, provider: d.provider }] });
  });
  window.dispatchEvent(new Event("eip6963:requestProvider"));
}

function remembered(): string | null {
  try {
    return localStorage.getItem(WALLET_CHOICE_KEY);
  } catch {
    // storage refused (a private window): the choice lasts for this page only
    return null;
  }
}
function remember(rdns: string): void {
  try {
    localStorage.setItem(WALLET_CHOICE_KEY, rdns);
  } catch {
    // storage refused (a private window): the choice lasts for this page only
  }
  chosenNow = rdns;
}
let chosenNow: string | null = null;

function legacy(): Eip1193 | null {
  const w = window as unknown as { okxwallet?: Eip1193; ethereum?: Eip1193 };
  return w.okxwallet ?? w.ethereum ?? null;
}

/**
 * The wallet to ask now, without asking the player: the chosen one, the only one, or the old way. For checks that only
 * need to know whether there is a wallet, and for following the account of the one in use.
 */
export function walletNow(): Eip1193 | null {
  if (typeof window === "undefined") return null;
  discoverWallets();
  const all = useWallets.getState().announced;
  const pick = chosenNow ?? remembered();
  const chosen = pick ? all.find((w) => w.info.rdns === pick) : undefined;
  if (chosen) return chosen.provider;
  // one wallet: that one; several and none chosen yet: the first, until the player is asked (chooseWallet)
  return all[0]?.provider ?? legacy();
}

/**
 * The wallet to send to: as `walletNow`, but with two or more wallets and none chosen yet, the player is asked which
 * (WalletChoice), and the answer kept. A question turned down is a wallet turned down (the "rejected" words).
 */
export async function chooseWallet(): Promise<Eip1193 | null> {
  if (typeof window === "undefined") return null;
  discoverWallets();
  // wallets answer the request within a task; one that has not yet announced gets that long
  if (!useWallets.getState().announced.length) await new Promise((r) => setTimeout(r, 0));
  const all = useWallets.getState().announced;
  if (all.length < 2) return walletNow();
  const pick = chosenNow ?? remembered();
  const chosen = pick ? all.find((w) => w.info.rdns === pick) : undefined;
  if (chosen) return chosen.provider;
  const rdns = await new Promise<string | null>((answer) => useWallets.setState({ asking: { options: all, answer } }));
  useWallets.setState({ asking: null });
  const got = rdns ? all.find((w) => w.info.rdns === rdns) : undefined;
  if (!got) throw Object.assign(new Error("User rejected the request: no wallet was chosen"), { code: 4001 });
  remember(got.info.rdns);
  return got.provider;
}
