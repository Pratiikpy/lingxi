/**
 * HB7-5 (W10): the wallet's account followed while the game is open. Rabby, OKX Wallet and MetaMask tell a connected
 * page when the player picks another account (EIP-1193 `accountsChanged`); the founder and season-pass cards then show
 * what the new account holds and may buy, never the last account's eggs or pass. An empty list (the site disconnected
 * in the wallet) forgets the wallet on screen, so the cards ask to check again.
 */
import { deployment, injected } from "./network";
import { type Eip1193, useWallets } from "./wallets";

const followed = new WeakSet<Eip1193>();

/** Follows one wallet's account; only the wallet in use (HB7-8: the one chosen among several) moves the cards. */
function follow(provider: Eip1193 | null): void {
  if (!provider?.on || followed.has(provider)) return;
  followed.add(provider);
  provider.on("accountsChanged", (accounts) => {
    if (injected() === provider) void accountChanged(accounts);
  });
}

let following = false;

/** Starts following the wallet's account, once per page; nothing happens in a browser with no wallet. */
export function followWalletAccount(): void {
  if (following) return;
  const now = injected();
  if (!now?.on && !useWallets.getState().announced.length) return;
  following = true;
  follow(now);
  // a wallet that announces itself later (EIP-6963), and the one the player chooses among several
  for (const w of useWallets.getState().announced) follow(w.provider);
  useWallets.subscribe((s) => s.announced.forEach((w) => follow(w.provider)));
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
