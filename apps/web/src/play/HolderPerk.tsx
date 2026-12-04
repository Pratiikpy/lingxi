/**
 * The holder perks, named on the hatch screen (H9): what TapeOut holders get, and a check of this wallet that reads its
 * balances only (nothing is signed, nothing is paid). A Test1 holder's eggs above turn gilded the moment the check
 * answers; the pin itself is claimed from the Pet tab once the pet has hatched.
 */
import { useState } from "react";
import { useLang } from "../i18n";
import { walletAddress } from "../game/network";
import { readHoldings, readPinStatus, useHoldings } from "../game/holders";
import { play } from "../game/sound";
import { errorText } from "../game/errorText";

export function HolderPerkNote() {
  const lang = useLang((s) => s.lang);
  const L = (en: string, zh: string) => (lang === "zh" ? zh : en);
  const { held, set } = useHoldings();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  const check = async () => {
    play("tap");
    setBusy(true);
    setNote("");
    try {
      // only the address is asked for: no network switch, nothing to sign (C3)
      const who = await walletAddress();
      const [h, pin] = await Promise.all([readHoldings(who), readPinStatus(who)]);
      set({ ...h, ...pin });
      play("success");
    } catch (e) {
      setNote(
        errorText(e) === "noWallet"
          ? L(
              "No wallet found in this browser. Open Lingxi in the OKX Wallet app, or a browser with a wallet.",
              "这个浏览器里没有钱包。请在 OKX 钱包应用里打开灵犀，或用装了钱包的浏览器。",
            )
          : L("Couldn't read the wallet just now.", "暂时读不到这个钱包。"),
      );
    }
    setBusy(false);
  };

  const gives = held
    ? [
        held.test1 &&
          L(
            "your eggs hatch from a gilded shell (you hold a TapeCode-Test1)",
            "你的蛋从镀金蛋壳里孵出来（你持有 TapeCode-Test1）",
          ),
        held.rig &&
          L("your home can wear the rig bay (you hold a TapeOut Rig)", "你的家能换上矿机间（你持有 TapeOut 矿机）"),
        held.snapshot &&
          L(
            "you held BEM or FAB at the snapshot (block 76,052,000)",
            "你在快照时（第 76,052,000 个区块）持有 BEM 或 FAB",
          ),
        !held.pinClaimed &&
          (held.test1 || held.rig || held.snapshot) &&
          L(
            "a free holder pin, to claim in the Pet tab once your pet has hatched",
            "一枚免费的持有人徽章，宠物孵出来后在宠物页领取",
          ),
        held.pinClaimed && L("this wallet's holder pin is already claimed", "这个钱包的持有人徽章已经领过了"),
        held.bem && L("the BEM holder mark", "BEM 持有人标记"),
        held.fab && L("the FAB holder mark", "FAB 持有人标记"),
      ].filter((x): x is string => !!x)
    : [];

  return (
    <section className="hatch-perk" aria-labelledby="hatch-perk-h">
      <p id="hatch-perk-h" className="hatch-perk-h">
        {L("Hold TapeOut?", "持有 TapeOut？")}
      </p>
      {!held ? (
        <>
          <p className="hatch-perk-p">
            {L(
              "Optional. TapeOut holders get a gilded egg and a free pin for their pet. Checking only reads your wallet: nothing to sign, nothing to pay.",
              "可选。TapeOut 持有人能得到镀金蛋，还能给宠物领一枚免费徽章。只读取钱包：不用签名，不花钱。",
            )}
          </p>
          <details className="hatch-perk-more">
            <summary>{L("Who counts as a holder", "谁算持有人")}</summary>
            <p className="hatch-perk-p">
              {L(
                "A TapeCode-Test1 gilds your eggs. Test1 and Rig holders, and wallets that held at least 0.1 BEM or 10 FAB at the snapshot (X Layer block 76,052,000), get the free pin.",
                "持有 TapeCode-Test1，蛋就是镀金的。Test1 和矿机的持有人，以及在快照时（X Layer 第 76,052,000 个区块）持有至少 0.1 BEM 或 10 FAB 的钱包，都能领免费徽章。",
              )}
            </p>
          </details>
        </>
      ) : gives.length ? (
        <ul className="hatch-perk-list" aria-label={L("This wallet gives", "这个钱包能得到")}>
          {gives.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ul>
      ) : (
        <p className="hatch-perk-p">
          {L(
            "This wallet holds no TapeCode-Test1, Rig, BEM or FAB on X Layer, so there is nothing to claim; nothing changed and nothing was spent. A wallet that held at least 0.1 BEM or 10 FAB at block 76,052,000 can still claim the pin in the Pet tab.",
            "这个钱包在 X Layer 上没有 TapeCode-Test1、矿机、BEM 或 FAB，所以没有可领的东西；什么都没变，也没花钱。在第 76,052,000 个区块时持有至少 0.1 BEM 或 10 FAB 的钱包，仍可在宠物页领取徽章。",
          )}
        </p>
      )}
      <button type="button" className="hatch-perk-btn" disabled={busy} onClick={() => void check()}>
        {busy ? L("Checking…", "查看中……") : held ? L("Check again", "再查一次") : L("Check my wallet", "查看我的钱包")}
      </button>
      {note && (
        <p className="hatch-perk-p" role="alert">
          {note}
        </p>
      )}
    </section>
  );
}
