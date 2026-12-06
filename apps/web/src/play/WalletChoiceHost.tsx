/**
 * HB7-8: where the wallet question is drawn, on the egg screen and in the game alike. Its code loads only when a browser
 * with two or more wallets is asked to send something, so nobody else pays for it.
 */
import { Suspense, lazy } from "react";
import { useWallets } from "../game/wallets";

const WalletChoice = lazy(() => import("./WalletChoice"));

export function WalletChoiceHost() {
  const asking = useWallets((s) => s.asking !== null);
  if (!asking) return null;
  return (
    <Suspense fallback={null}>
      <WalletChoice />
    </Suspense>
  );
}
