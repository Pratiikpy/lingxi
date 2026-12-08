/**
 * The founder eggs' sale card (plan 47 A3): on the egg screen under the three eggs, and first in the item shop. It says
 * what an egg is in one line, how many are left of the 419, the price, when the sale closes and whether the first day
 * (for TapeOut holders) is on; it buys one or two at the price shown, finds the holder way itself on the first day, and
 * says plainly why anything did not happen. Inside Telegram it explains that buying needs a wallet and offers the
 * browser. Everything shown is read from FounderEggs on X Layer; nothing here changes how a pet thinks or plays.
 */
import { useEffect, useMemo } from "react";
import { create } from "zustand";
import { formatEther } from "viem";
import { FOUNDER_SHELL, boundingBox, drawEgg } from "@lingxi/art";
import { useLang } from "../../i18n";
import { play } from "../../game/sound";
import { explorerTx } from "../../game/network";
import { inTelegram, openInBrowser } from "../../game/telegram";
import { walletNeeded } from "../../game/move";
import {
  buyEggs,
  checkWallet,
  followPurchase,
  founderProblem,
  foundersOn,
  readEggs,
  readSale,
  useFounders,
} from "../../game/founders";
import { Sprite } from "../Sprite";
import { problemText } from "./founderWords";
import "./founders.css";
import { zhText } from "../../i18n/spaced";

type Lang = "en" | "zh";

interface CardNote {
  text: string;
  tx?: string;
  ok: boolean;
}
/** a purchase under way, its step, and how many eggs are chosen: kept outside the card, so a redraw keeps them */
const useCardWork = create<{ busy: null | "buy" | "check"; step: string; quantity: number }>(() => ({
  busy: null,
  step: "",
  quantity: 1,
}));
const useCardNotes = create<Partial<Record<"hatch" | "shop", CardNote | null>>>(() => ({}));

// CI-1: one formatter per language, made once: toLocaleString with options builds a new one on every call, and the sale
// line asks for two dates on every draw of the card
const dateFormats: Partial<Record<Lang, Intl.DateTimeFormat>> = {};
const when = (sec: number, lang: Lang) =>
  (dateFormats[lang] ??= new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })).format(new Date(sec * 1000));

/** OKB with no trailing zeros: 0.1, 0.25. */
export const okb = (wei: bigint): string => formatEther(wei);

/** The dawn-shell egg the card and the confirm screen show. */
export function FounderEggArt({ scale = 3 }: { scale?: number }) {
  const art = useMemo(() => {
    const canvas = drawEgg("coral", 0);
    const b = boundingBox(canvas);
    return { canvas, crop: { x: Math.max(0, b.x - 1), y: Math.max(0, b.y - 1), w: b.w + 2, h: b.h + 2 } };
  }, []);
  return <Sprite canvas={art.canvas} palette={FOUNDER_SHELL} scale={scale} crop={art.crop} label="" />;
}

export function FounderEggCard({ where, onUse }: { where: "hatch" | "shop"; onUse?: (egg: number) => void }) {
  const lang = useLang((s) => s.lang) as Lang;
  const L = (en: string, zh: string) => (lang === "zh" ? zh : en);
  const sale = useFounders((s) => s.sale);
  const saleState = useFounders((s) => s.saleState);
  const wallet = useFounders((s) => s.wallet);
  const held = useFounders((s) => (s.wallet ? (s.eggs[s.wallet] ?? null) : null));
  const boughtHere = useFounders((s) => (s.wallet ? (s.bought[s.wallet] ?? 0) : 0));
  // F4: a wallet known here (kept from an earlier visit) whose purchases are still being read is offered nothing yet,
  // so a wallet that has bought its eggs never sees them offered again for a moment after a reload
  const walletPending = useFounders((s) => !!s.wallet && !(s.wallet in s.bought) && !s.unread?.[s.wallet]);
  const quantity = useCardWork((s) => s.quantity);
  const setQuantity = (n: number) => useCardWork.setState({ quantity: n });
  // a purchase under way stays under way when the card is drawn again (one purchase at a time, never a second press)
  const busy = useCardWork((s) => s.busy);
  const step = useCardWork((s) => s.step);
  const setBusy = (b: null | "buy" | "check") => useCardWork.setState({ busy: b });
  const setStep = (t: string) => useCardWork.setState({ step: t });
  // kept outside the card, so the answer to a purchase survives the egg screen being drawn again when the full game
  // takes over from the first visit's screen
  const note = useCardNotes((s) => s[where] ?? null);
  const setNote = (n: CardNote | null) => useCardNotes.setState({ [where]: n });

  useEffect(() => {
    void readSale();
    const w = useFounders.getState().wallet;
    if (w) void readEggs(w);
  }, []);
  if (!foundersOn()) return null;

  const telegram = inTelegram();
  // with a pet, the move sheet carries the pets to the browser; before the first hatch there is nothing to carry, so
  // the game opens there as it is
  const toBrowser = () => {
    if (where === "shop") walletNeeded();
    else openInBrowser(new URL("play.html", document.baseURI).href);
  };
  const first = held?.[0];
  const txLink = note?.tx ? explorerTx(note.tx) : null;
  // what this wallet may still buy: the per-wallet cap less what it has bought, once the wallet is known
  const room = sale ? Math.max(0, Math.min(sale.left, sale.perWallet - (wallet ? boughtHere : 0))) : 0;
  const q = Math.max(1, Math.min(quantity, room || 1));

  const check = async () => {
    play("tap");
    setBusy("check");
    setNote(null);
    try {
      const got = await checkWallet();
      setNote({
        ok: true,
        text: got.eggs.length
          ? L(
              `This wallet holds founder egg${got.eggs.length > 1 ? "s" : ""} ${got.eggs.map((n) => `#${n}`).join(", ")}.`,
              zhText`这个钱包里有创始蛋 ${got.eggs.map((n) => `#${n}`).join("、")}。`,
            )
          : L("This wallet holds no unused founder egg.", "这个钱包里没有未用的创始蛋。"),
      });
    } catch (e) {
      setNote({ ok: false, text: problemText(founderProblem(e), lang) });
    }
    setBusy(null);
  };

  const buy = async () => {
    if (!sale) return;
    play("tap");
    setBusy("buy");
    setNote(null);
    try {
      const out = await buyEggs(q, sale.price, (s) =>
        setStep(
          s === "wallet"
            ? L("Opening your wallet on X Layer…", "正在 X Layer 上打开钱包……")
            : s === "holder"
              ? L("Finding your holder proof (nothing to sign)…", "正在找你的持有人证明（不用签名）……")
              : L(
                  `Confirm in your wallet: ${okb(sale.price * BigInt(q))} OKB plus a small network fee.`,
                  zhText`请在钱包里确认：${okb(sale.price * BigInt(q))} OKB，另加一点网络费。`,
                ),
        ),
      );
      play("success");
      setNote({ ok: true, tx: out.tx, text: boughtText(out.eggs, !!out.holder) });
    } catch (e) {
      const problem = founderProblem(e);
      if (problem === "stillPending" && e instanceof Error && "tx" in e && typeof e.tx === "string") {
        // HB8-18: sent and not confirmed yet. Said so, with the transaction, and the purchase stays under way (no second
        // Buy) while it is followed; once X Layer confirms it the card says what was bought
        setNote({ ok: true, tx: e.tx, text: problemText("stillPending", lang) });
        setStep("");
        const eggs = await followPurchase(e.tx);
        if (eggs?.length) {
          play("success");
          setNote({ ok: true, tx: e.tx, text: boughtText(eggs, sale.phase === "holders") });
        }
      } else {
        play("error");
        setNote({ ok: false, text: problemText(problem, lang) });
      }
    }
    setBusy(null);
    setStep("");
  };
  const boughtText = (eggs: number[], holder: boolean) =>
    L(
      `Founder egg${eggs.length > 1 ? "s" : ""} ${eggs.map((n) => `#${n}`).join(" and ")} ${eggs.length > 1 ? "are" : "is"} yours${holder ? ", bought on the holders' day" : ""}. ${where === "hatch" ? "Hatch from it with the choice below, or keep it for later." : "Use it on the Pet page, or keep it: an unused egg can be given or sold."}`,
      zhText`创始蛋 ${eggs.map((n) => `#${n}`).join("、")} 是你的了${holder ? "（持有人首日购买）" : ""}。${where === "hatch" ? "可以用下面的选项从它孵化，也可以先留着。" : "可以在宠物页用掉，也可以留着：没用过的蛋可以送人或卖掉。"}`,
    );

  const phaseLine = !sale
    ? null
    : sale.phase === "before"
      ? L(
          `Opens ${when(sale.opens, lang)}. The first day is for TapeOut holders; everyone from ${when(sale.holderEnds, lang)}.`,
          zhText`${when(sale.opens, lang)} 开售。第一天只给 TapeOut 持有人；${when(sale.holderEnds, lang)} 起人人都能买。`,
        )
      : sale.phase === "holders"
        ? L(
            `Holders' day: until ${when(sale.holderEnds, lang)}, for TapeOut holders (a Test1, a Rig, or BEM or FAB at the snapshot). Then everyone, until ${when(sale.closes, lang)}.`,
            zhText`持有人首日：到 ${when(sale.holderEnds, lang)} 为止，只给 TapeOut 持有人（Test1、矿机，或快照时的 BEM、FAB）。之后人人都能买，到 ${when(sale.closes, lang)}。`,
          )
        : sale.phase === "open"
          ? L(
              `Open to everyone until ${when(sale.closes, lang)}.`,
              zhText`人人都能买，到 ${when(sale.closes, lang)} 结束。`,
            )
          : L("The sale has closed. Eggs never sold were never made.", "发售已经结束。没卖出的蛋从来没有造出来。");
  const soldOut = !!sale && sale.left === 0 && sale.phase !== "closed";
  // a wallet known here that has bought its cap is not offered another egg (F3): it is told so instead
  const full = !!sale && !!wallet && sale.left > 0 && room === 0;
  const canBuy = !!sale && (sale.phase === "holders" || sale.phase === "open") && sale.left > 0 && !full;

  return (
    <section className={`founder-card founder-${where}`} aria-labelledby={`founder-h-${where}`}>
      <div className="founder-top">
        <span className="founder-egg" aria-hidden="true">
          <FounderEggArt scale={2} />
        </span>
        <div>
          <p className="founder-title" id={`founder-h-${where}`}>
            {L("Founder egg", "创始蛋")}
            {sale && (
              <span className="founder-left">
                {L(` · ${sale.left} of ${sale.supply} left`, zhText` · 还剩 ${sale.left} / ${sale.supply}`)}
              </span>
            )}
          </p>
          <p className="founder-what">
            {L(
              "A numbered egg for the first supporters. The pet it makes wears its line's dawn colours for life: a look, never power.",
              "给最早支持者的编号蛋。用它的宠物一辈子穿着本系的晨曦配色：只是样子，不加任何能力。",
            )}
          </p>
        </div>
      </div>
      {saleState === "error" && !sale ? (
        <p className="small" role="status">
          {L("The sale couldn't be read just now. ", "暂时读不到发售情况。")}
          <button type="button" className="link" onClick={() => void readSale()}>
            {L("Try again", "再试一次")}
          </button>
        </p>
      ) : !sale ? (
        <p className="small thinking-dots" aria-live="polite">
          {L("Reading the sale from X Layer", "正在从 X Layer 读取发售情况")}
        </p>
      ) : (
        <>
          <p className="founder-terms">
            <b>{L(`${okb(sale.price)} OKB each`, zhText`每颗 ${okb(sale.price)} OKB`)}</b>
            <span>{L(` · at most ${sale.perWallet} per wallet`, zhText` · 每个钱包最多 ${sale.perWallet} 颗`)}</span>
          </p>
          <p className={`small founder-phase phase-${sale.phase}`}>
            {soldOut ? problemText("soldOut", lang) : phaseLine}
          </p>
          {telegram && canBuy ? (
            <div className="founder-tg">
              <p className="small">
                {L(
                  "Buying needs a wallet, and Telegram has none. Open Lingxi in your browser to buy; your pets come with you.",
                  "购买需要钱包，Telegram 里没有。请在浏览器里打开灵犀来买；你的宠物会一起带过去。",
                )}
              </p>
              <button type="button" className="btn primary" onClick={() => (play("tap"), toBrowser())}>
                {L("Open in the browser", "在浏览器里打开")}
              </button>
            </div>
          ) : walletPending && canBuy ? (
            <p className="small thinking-dots founder-reading" aria-live="polite">
              {L("Reading what this wallet has bought", "正在读取这个钱包买过的蛋")}
            </p>
          ) : full ? (
            <p className="small founder-full" role="status">
              {L(
                `This wallet has bought its ${sale.perWallet} founder eggs, as many as one wallet may buy.`,
                zhText`这个钱包已经买了 ${sale.perWallet} 颗创始蛋，到了每个钱包的上限。`,
              )}
            </p>
          ) : (
            canBuy && (
              <div className="founder-buy">
                {room > 1 && (
                  <div className="founder-qty" role="radiogroup" aria-label={L("How many", "买几颗")}>
                    {Array.from({ length: room }, (_, i) => i + 1).map((n) => (
                      <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={q === n}
                        className={q === n ? "on" : ""}
                        onClick={() => (play("tap"), setQuantity(n))}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                )}
                <button type="button" className="btn primary" disabled={busy !== null} onClick={() => void buy()}>
                  {busy === "buy"
                    ? L("Buying…", "购买中……")
                    : sale.phase === "holders"
                      ? L(
                          `Buy as a holder · ${okb(sale.price * BigInt(q))} OKB`,
                          zhText`持有人购买 · ${okb(sale.price * BigInt(q))} OKB`,
                        )
                      : L(
                          `Buy ${q} egg${q > 1 ? "s" : ""} · ${okb(sale.price * BigInt(q))} OKB`,
                          zhText`买 ${q} 颗 · ${okb(sale.price * BigInt(q))} OKB`,
                        )}
                </button>
              </div>
            )
          )}
          {!telegram && (
            <p className="small founder-held">
              {held && held.length > 0 ? (
                <>
                  {L(
                    `Your wallet holds egg${held.length > 1 ? "s" : ""} ${held.map((n) => `#${n}`).join(", ")}.`,
                    zhText`你的钱包里有蛋 ${held.map((n) => `#${n}`).join("、")}。`,
                  )}{" "}
                  {onUse && first !== undefined && (
                    <button type="button" className="link" onClick={() => (play("tap"), onUse(first))}>
                      {L(`Hatch from egg #${first}`, zhText`从创始蛋 #${first} 孵化`)}
                    </button>
                  )}
                </>
              ) : (
                <button type="button" className="link" disabled={busy !== null} onClick={() => void check()}>
                  {busy === "check"
                    ? L("Checking…", "查看中……")
                    : wallet
                      ? L("Check my wallet again", "再查一次我的钱包")
                      : L("Already have an egg? Check my wallet", "已经有蛋？查看我的钱包")}
                </button>
              )}
            </p>
          )}
        </>
      )}
      {step && (
        <p className="small" role="status">
          {step}
        </p>
      )}
      {note && (
        <p className={`small founder-note ${note.ok ? "ok" : "bad"}`} role={note.ok ? "status" : "alert"}>
          {note.text}{" "}
          {txLink && (
            <a href={txLink} target="_blank" rel="noopener noreferrer">
              {L("See the transaction", "查看交易")}
            </a>
          )}
        </p>
      )}
      <p className="small founder-fine">
        <a href="founders.html">{L("The founders' wall", "创始者名录")}</a>
        {L(
          " · Paid in OKB on X Layer; unused eggs are ordinary NFTs you can give or sell.",
          " · 在 X Layer 上用 OKB 支付；没用过的蛋是普通 NFT，可以送人或卖掉。",
        )}
      </p>
    </section>
  );
}
