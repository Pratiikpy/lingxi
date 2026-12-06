/**
 * HB7-5 (W10): the wallet's account followed while the game is open. Rabby, OKX Wallet and MetaMask tell a connected
 * page when the player picks another account (EIP-1193 `accountsChanged`); the founder and season-pass cards then show
 * what the new account holds and may buy, never the last account's eggs or pass. An empty list (the site disconnected
 * in the wallet) forgets the wallet on screen, so the cards ask to check again.
 */
import { deployment, injected } from "./network";

interface Watchable {
  on?: (event: "accountsChanged", listener: (accounts: unknown) => void) => void;
}

let following = false;

/** Starts following the wallet's account, once per page; nothing happens in a browser with no wallet. */
export function followWalletAccount(): void {
  if (following) return;
  const provider = injected() as Watchable | null;
  if (!provider?.on) return;
  following = true;
  provider.on("accountsChanged", (accounts) => void accountChanged(accounts));
}

const has = (k: "founderEggs" | "seasonPass") => !!(deployment as Record<string, unknown> | undefined)?.[k];

/** What the cards show once the wallet names `accounts` (the first is the one in use). */
export async function accountChanged(accounts: unknown): Promise<void> {
  const first = Array.isArray(accounts) ? accounts[0] : undefined;
  const next = typeof first === "string" && /^0x[0-9a-fA-F]{40}$/.test(first) ? first.toLowerCase() : null;
  const reads: Array<Promise<unknown>> = [];
  if (has("founderEggs")) {
    const f = await import("./founders");
    if (f.useFounders.getState().wallet !== next) {
      f.useFounders.setState({ wallet: next });
      if (next) reads.push(f.readEggs(next));
    }
  }
  if (has("seasonPass")) {
    const p = await import("./passes");
    if (p.usePasses.getState().wallet !== next) {
      p.usePasses.setState({ wallet: next });
      if (next) reads.push(p.readHeld(next));
    }
  }
  await Promise.all(reads);
}
