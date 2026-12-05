/**
 * Row M, the miner's lamp, in the Pet tab under the holder pin: the wallet the holder panel read, its lifetime FAB
 * mined with FabX (read from X Layer by Lingxi's index), the lamp's level, and where that comes from. A wallet that has
 * mined takes the lamp in one tap (nothing signed, nothing paid) and may put it on; one that has not is told how it is
 * earned. Cosmetic only.
 */
import { useEffect, useState } from "react";
import { LAMP_STEPS, type Pet, toNextLevel, fabText } from "@lingxi/game";
import { outfitOf } from "@lingxi/world";
import { useLang } from "../i18n";
import { useLamp } from "../game/lamp";
import { explorerTx } from "../game/network";
import { play } from "../game/sound";
import { useWorld } from "../game/world";
import { zhText } from "../i18n/spaced";

const LEVEL_WORDS = {
  en: ["dark", "a dim glow", "a steady glow", "bright, with rays", "blazing, with a halo"],
  zh: ["没亮", "微微发光", "稳稳发光", "明亮，带光芒", "耀眼，带光环"],
} as const;

export function MinerLampPanel({ pet, wallet }: { pet: Pet; wallet: string }) {
  const zh = useLang((s) => s.lang) === "zh";
  const L = (en: string, z: string) => (zh ? z : en);
  const { reading, read } = useLamp();
  const owned = useWorld((s) => s.world.wardrobe?.owned.includes("lamp") ?? false);
  const worn = useWorld((s) => outfitOf(s.world, String(pet.bornAt)).head === "lamp");
  const [state, setState] = useState<"reading" | "ready" | "error">(
    reading?.wallet === wallet.toLowerCase() ? "ready" : "reading",
  );
  const mine = reading?.wallet === wallet.toLowerCase() ? reading : null;

  useEffect(() => {
    let live = true;
    void read(wallet).then((ok) => {
      if (live) setState(ok ? "ready" : "error");
    });
    return () => {
      live = false;
    };
  }, [wallet, read]);

  const take = () => {
    play("success");
    useWorld.getState().giveLamp();
  };
  const putOn = () => {
    play("tap");
    useWorld.getState().wear(String(pet.bornAt), "head", "lamp");
  };

  return (
    <div className="miner-lamp">
      <p className="label">{L("Miner's lamp", "矿工灯")}</p>
      <p className="small">
        {L(
          "A free lamp for wallets that mine with FabX's Proof-of-Design: its glow is the FAB the wallet has mined, read from X Layer. Cosmetic only.",
          "给用 FabX 设计证明挖矿的钱包的免费矿工灯：它的亮度就是这个钱包挖到的 FAB，读自 X Layer。只是外观。",
        )}
      </p>
      {!mine && state === "reading" && (
        <p className="small" role="status">
          {L("Reading the mining…", "正在读挖矿记录……")}
        </p>
      )}
      {!mine && state === "error" && (
        <p className="small sp-warn" role="alert">
          {L("The mining could not be read just now. Try again in a moment.", "暂时读不到挖矿记录，稍后再试。")}
        </p>
      )}
      {mine && (
        <>
          {mine.level === 0 ? (
            <p className="small">
              {L(
                "This wallet has not mined FAB yet. Mine on fabx.tech and the lamp lights with your first claim.",
                "这个钱包还没有挖到 FAB。去 fabx.tech 挖矿，第一次领取后这盏灯就会亮。",
              )}
            </p>
          ) : (
            <p className="miner-lamp-level">
              <b>
                {L(
                  `${mine.fab} FAB mined: ${LEVEL_WORDS.en[mine.level]}`,
                  zhText`已挖 ${mine.fab} FAB：${LEVEL_WORDS.zh[mine.level]}`,
                )}
              </b>
              <span className="small">
                {mine.level < 4 &&
                  L(
                    `${fabText(toNextLevel(BigInt(mine.claimed)) ?? 0n)} FAB more brightens it (lines at ${LAMP_STEPS.map((n) => n.toLocaleString("en-US")).join(", ")} FAB).`,
                    zhText`再挖 ${fabText(toNextLevel(BigInt(mine.claimed)) ?? 0n)} FAB 会更亮（分界：${LAMP_STEPS.map((n) => n.toLocaleString("en-US")).join("、")} FAB）。`,
                  )}
              </span>
            </p>
          )}
          {mine.level > 0 && !owned && (
            <button type="button" className="btn primary" onClick={take}>
              {L("Take the lamp", "领取矿工灯")}
            </button>
          )}
          {mine.level > 0 && owned && !worn && (
            <button type="button" className="btn" onClick={putOn}>
              {L(`Put it on ${pet.name}`, zhText`给${pet.name}戴上`)}
            </button>
          )}
          {owned && worn && <p className="small">{L(`${pet.name} is wearing it.`, zhText`${pet.name}正戴着它。`)}</p>}
          {!mine.caughtUp && (
            <p className="small" role="status">
              {L(
                `Lingxi is still reading X Layer (block ${mine.readTo.toLocaleString("en-US")}); the figure may rise.`,
                zhText`灵犀还在读取 X Layer（第 ${mine.readTo.toLocaleString("en-US")} 个区块），这个数字可能还会变大。`,
              )}
            </p>
          )}
          <p className="small miner-lamp-source">
            {L(
              `Read from FabX's PoD contract ${mine.contract.slice(0, 6)}…${mine.contract.slice(-4)} on X Layer, up to block ${mine.readTo.toLocaleString("en-US")}, ${new Date(mine.at).toLocaleString("en")}: ${mine.claims} claim${mine.claims === 1 ? "" : "s"}.`,
              zhText`读自 X Layer 上 FabX 的 PoD 合约 ${mine.contract.slice(0, 6)}…${mine.contract.slice(-4)}，读到第 ${mine.readTo.toLocaleString("en-US")} 个区块，${new Date(mine.at).toLocaleString("zh-CN")}：共 ${mine.claims} 次领取。`,
            )}{" "}
            {mine.last
              // one link a transaction: a claim of several miners at once (claimMany) is one transaction
              .filter((c, i, all) => all.findIndex((x) => x.tx === c.tx) === i)
              .map((c) => ({ c, href: explorerTx(c.tx) }))
              .filter((x): x is { c: (typeof mine.last)[number]; href: string } => !!x.href)
              .slice(0, 3)
              .map(({ c, href }) => (
                <a key={c.tx} href={href} target="_blank" rel="noreferrer" className="tap">
                  {L(`claim at block ${c.block}`, zhText`第 ${c.block} 区块的领取`)}
                </a>
              ))}
          </p>
          {state === "error" && (
            <p className="small sp-warn" role="alert">
              {L(
                "The mining could not be read just now; this is the last reading.",
                "暂时读不到挖矿记录；这是上次读到的。",
              )}
            </p>
          )}
        </>
      )}
    </div>
  );
}
