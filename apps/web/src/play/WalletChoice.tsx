/**
 * HB7-8 (W12): the question asked once when a browser holds two or more wallets: which one Lingxi should use. Each is
 * named and shown by the icon it announced (EIP-6963); the answer is kept on this device (game/wallets.ts).
 */
import { useLang } from "../i18n";
import { play } from "../game/sound";
import { useWallets } from "../game/wallets";
import "./walletChoice.css";

/** Only data: URLs drawn: an icon is the wallet's own, never a request to somewhere else. */
const safeIcon = (icon: string) => (/^data:image\/(svg\+xml|png|webp|jpeg)[;,]/.test(icon) ? icon : null);

export default function WalletChoice() {
  const asking = useWallets((s) => s.asking);
  const zh = useLang((s) => s.lang) === "zh";
  if (!asking) return null;
  return (
    <div className="wallet-modal" role="dialog" aria-modal="true" aria-labelledby="wallet-choice-q">
      <div className="wallet-card">
        <p id="wallet-choice-q">
          {zh
            ? "这个浏览器里有不止一个钱包。灵犀用哪一个？以后都用它，可以在钱包里随时断开。"
            : "This browser has more than one wallet. Which should Lingxi use? It keeps to that one; you can disconnect it in the wallet at any time."}
        </p>
        <div className="wallet-list">
          {asking.options.map((w) => {
            const icon = safeIcon(w.info.icon);
            return (
              <button
                key={w.info.rdns}
                type="button"
                className="btn wallet-pick"
                onClick={() => (play("tap"), asking.answer(w.info.rdns))}
              >
                {icon && <img src={icon} alt="" width={28} height={28} />}
                <span>{w.info.name}</span>
              </button>
            );
          })}
        </div>
        <button type="button" className="btn" data-dismiss onClick={() => (play("tap"), asking.answer(null))}>
          {zh ? "先不了" : "Not now"}
        </button>
      </div>
    </div>
  );
}
