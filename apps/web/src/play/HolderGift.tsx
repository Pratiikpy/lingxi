/**
 * The holder pin (plan 4.12): a free outfit for holders of TapeCode-Test1, a TapeOut Rig, or BEM or FAB at the
 * snapshot block. The wallet is read first, so the screen says which way it can claim before anything is signed;
 * a Test1 holder types their token's number (the collection cannot list tokens by owner) and it is checked on
 * chain. The snapshot file is used only when its rebuilt root equals the gift contract's.
 */

import { useEffect, useEffectEvent, useState } from "react";
import {
  type GiftTerms,
  type GiftWay,
  type Snapshot,
  type SnapshotFile,
  checkTest1,
  claimGift,
  formatBem,
  giftClaimed,
  giftTerms,
  giftWaysOf,
  loadSnapshot,
} from "@lingxi/chain";
import type { Pet } from "@lingxi/game";
import { useLang } from "../i18n";
import { accountOf, connectWallet, deployment, publicClient } from "../game/chain";
import { useDesigns } from "../game/designs";
import { play } from "../game/sound";
import { OnPet } from "./FashionMarket";
import { firstLine } from "../game/errorText";
import { test1Lookup } from "../game/test1Lookup";
import { zhText } from "../i18n/spaced";
import { whileSent } from "../game/sent";

type Lang = "en" | "zh";
const WAY_NAME: Record<GiftWay["label"], { en: string; zh: string }> = {
  test1: { en: "your TapeCode-Test1", zh: "你的 TapeCode-Test1" },
  rig: { en: "your TapeOut Rig", zh: "你的 TapeOut 矿机" },
  bem: { en: "your BEM", zh: "你持有的 BEM" },
  fab: { en: "your FAB", zh: "你持有的 FAB" },
};

/** Chinese text around a phrase that may start or end in Latin letters ("FAB"): a space only where Latin meets Han. */
const zhAround = (before: string, phrase: string, after: string) =>
  `${before}${/^[A-Za-z0-9]/.test(phrase) ? " " : ""}${phrase}${/[A-Za-z0-9]$/.test(phrase) ? " " : ""}${after}`;

export function HolderGiftPanel({ pet, wallet }: { pet: Pet; wallet: string }) {
  const lang = useLang((s) => s.lang) as Lang;
  const L = (en: string, zh: string) => (lang === "zh" ? zh : en);
  const refreshDesigns = useDesigns((s) => s.refresh);
  const [terms, setTerms] = useState<GiftTerms | null>(null);
  const [claimed, setClaimed] = useState<boolean | null>(null);
  // null while the wallet is being read (a Test1's number is found by reading every owner: a few seconds)
  const [ways, setWays] = useState<GiftWay[] | null>(null);
  const [test1Unread, setTest1Unread] = useState(false);
  const [snapDate, setSnapDate] = useState<Date | null>(null);
  const [number, setNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  const readFailed = useEffectEvent(() =>
    setNote(L("The holder pin couldn't be read just now.", "暂时读不到持有人徽章。")),
  );
  useEffect(() => {
    if (!deployment?.holderGift) return;
    let live = true;
    void (async () => {
      try {
        const t = await giftTerms(publicClient, deployment!);
        if (!t || !live) return;
        const who = wallet as `0x${string}`;
        // the snapshot of BEM and FAB holders ships with the site; a file that does not match the contract is ignored
        let snap: Snapshot | null = null;
        try {
          const file = (await (await fetch(new URL("holder-snapshot.json", document.baseURI))).json()) as SnapshotFile;
          snap = loadSnapshot(file, t);
        } catch {
          snap = null;
        }
        // the terms show at once; the ways follow, since finding a Test1 reads every token's owner
        const [c, blk] = await Promise.all([
          giftClaimed(publicClient, t, who),
          // the snapshot's date is shown when read; the terms and the claim do not depend on it
          publicClient.getBlock({ blockNumber: t.snapshotBlock }).catch(() => null),
        ]);
        if (!live) return;
        setSnapDate(blk ? new Date(Number(blk.timestamp) * 1000) : null);
        setTerms(t);
        setClaimed(c);
        if (c) setWays([]);
        else {
          const w = await giftWaysOf(publicClient, t, who, snap, await test1Lookup(who));
          if (!live) return;
          setWays(w.ways);
          setTest1Unread(w.test1 === "unreadable");
        }
        // a pin claimed earlier, or on another device, belongs in the wardrobe too: read this wallet's pieces
        if (c && useDesigns.getState().wallet?.toLowerCase() !== who.toLowerCase()) void refreshDesigns(who);
      } catch {
        if (live) readFailed();
      }
    })();
    return () => {
      live = false;
    };
  }, [wallet, refreshDesigns]);

  if (!deployment?.holderGift || !terms) return note ? <p className="small sp-warn">{note}</p> : null;

  const claim = async (way: GiftWay) => {
    setBusy(true);
    setNote("");
    try {
      const w = await connectWallet();
      if (accountOf(w).address.toLowerCase() !== wallet.toLowerCase()) throw new Error("wallet changed");
      await claimGift(publicClient, w, terms, way);
      setClaimed(true);
      await refreshDesigns(accountOf(w).address);
      setNote(
        L(
          `The holder pin is yours, claimed through ${WAY_NAME[way.label].en}. Wear it from the wardrobe.`,
          zhText`持有人徽章归你了（${zhAround("凭", WAY_NAME[way.label].zh, "领取")}）。去衣橱里穿上它吧。`,
        ),
      );
      play("success");
    } catch (e) {
      // HB8-18: sent and not confirmed yet: said so and followed while this stays busy, never "didn't go through"
      if (!(await whileSent(e, setNote, lang === "zh" ? "zh" : "en", "gift"))) {
        play("error");
        setNote(L(`That didn't go through: ${firstLine(e)}`, zhText`没有成功：${firstLine(e)}`));
      }
    }
    setBusy(false);
  };

  const claimWithNumber = async () => {
    if (!/^\d{1,7}$/.test(number)) {
      setNote(
        L(
          "Type the number of your TapeCode-Test1, as shown in your wallet.",
          "请填你的 TapeCode-Test1 编号（钱包里能看到）。",
        ),
      );
      return;
    }
    setBusy(true);
    setNote("");
    const r = await checkTest1(publicClient, terms, wallet as `0x${string}`, BigInt(number)).catch(
      () => "missing" as const,
    );
    setBusy(false);
    if (r === "ok") return claim({ kind: "nft", collection: terms.test1, tokenId: BigInt(number), label: "test1" });
    play("error");
    setNote(
      r === "notYours"
        ? L(`TapeCode-Test1 #${number} belongs to another wallet.`, zhText`TapeCode-Test1 #${number} 属于另一个钱包。`)
        : r === "used"
          ? L(
              `TapeCode-Test1 #${number} has already given its pin.`,
              zhText`TapeCode-Test1 #${number} 已经领过徽章了。`,
            )
          : L(`There is no TapeCode-Test1 #${number}.`, zhText`没有 TapeCode-Test1 #${number}。`),
    );
  };

  const pinKey = `c2:${terms.outfit}`;
  const when = snapDate
    ? snapDate.toLocaleDateString(lang === "zh" ? "zh-CN" : "en", { year: "numeric", month: "long", day: "numeric" })
    : `#${terms.snapshotBlock}`;
  return (
    <div className="holder-gift">
      <p className="label">{L("Holder pin", "持有人徽章")}</p>
      <div className="holder-gift-row">
        <OnPet pet={pet} id={pinKey} />
        <p className="small">
          {L(
            `A free pin for people who hold TapeOut things on X Layer: a TapeCode-Test1, a TapeOut Rig, or at least ${formatBem(terms.bemMin)} BEM or ${formatBem(terms.fabMin)} FAB on ${when} (a snapshot anyone can check). One per wallet, and each NFT gives it only once. It costs only gas.`,
            zhText`送给在 X Layer 上持有 TapeOut 资产的人：一枚 TapeCode-Test1、一台 TapeOut 矿机，或在 ${when} 持有至少 ${formatBem(terms.bemMin)} BEM 或 ${formatBem(terms.fabMin)} FAB（快照，任何人都能核对）。每个钱包一枚，每个 NFT 只能领一次。只需要网络手续费。`,
          )}
        </p>
      </div>
      {claimed ? (
        !note && (
          <p className="small fashion-have">
            {L(
              "You've claimed your holder pin. Wear it from the wardrobe.",
              "你已经领过持有人徽章了。去衣橱里穿上它吧。",
            )}
          </p>
        )
      ) : (
        <>
          {ways === null && (
            <p className="small" role="status">
              {L(
                "Reading this wallet's TapeCode-Test1, Rig and snapshot entry…",
                "正在读取这个钱包的 TapeCode-Test1、矿机和快照记录……",
              )}
            </p>
          )}
          {ways?.[0] && (
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={() => (play("tap"), void claim(ways[0]!))}
            >
              {busy
                ? L("Claiming…", "领取中……")
                : ways[0].kind === "nft" && ways[0].label === "test1"
                  ? L(
                      `Claim it with your TapeCode-Test1 #${ways[0].tokenId}`,
                      zhText`凭你的 TapeCode-Test1 #${ways[0].tokenId} 领取`,
                    )
                  : L(
                      `Claim it with ${WAY_NAME[ways[0].label].en}`,
                      zhAround("凭", WAY_NAME[ways[0].label].zh, "领取"),
                    )}
            </button>
          )}
          {test1Unread && (
            <p className="small sp-warn">
              {L(
                "This wallet's TapeCode-Test1 couldn't be looked up just now: type its number below.",
                "暂时查不到这个钱包的 TapeCode-Test1：请在下面填它的编号。",
              )}
            </p>
          )}
          {ways !== null && !ways.length && !test1Unread && (
            <p className="small">
              {L(
                "This wallet holds no unused TapeCode-Test1 or Rig and wasn't in the BEM or FAB snapshot, so there is nothing to claim and nothing was spent.",
                "这个钱包没有还没用过的 TapeCode-Test1 或矿机，也不在 BEM 或 FAB 快照里，所以没有可领的东西，也没花钱。",
              )}
            </p>
          )}
          {ways !== null && (
            <details className="holder-gift-test1-box" open={test1Unread || undefined}>
              <summary className="small">
                {L("Claim with a TapeCode-Test1 by its number", "用 TapeCode-Test1 的编号领取")}
              </summary>
              <form
                className="holder-gift-test1"
                onSubmit={(e) => {
                  e.preventDefault();
                  void claimWithNumber();
                }}
              >
                <label className="small">
                  {L("Its number, as your wallet shows it", "编号（钱包里能看到）")}
                  <input
                    inputMode="numeric"
                    value={number}
                    placeholder="#"
                    onChange={(e) => setNumber(e.target.value.replace(/\D/g, "").slice(0, 7))}
                  />
                </label>
                <button type="submit" className="btn" disabled={busy || !number}>
                  {L("Check and claim", "查看并领取")}
                </button>
              </form>
            </details>
          )}
        </>
      )}
      {note && (
        <p className="small" role="status">
          {note}
        </p>
      )}
    </div>
  );
}
