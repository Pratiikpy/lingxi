/**
 * The Pet page's "成长纪念" row with the keepsakes (plan 47 A5, "How a player meets it" 1): the pet's three days, 满月, 百日 and 周岁. For
 * every pet, each day's free party by its age on this device (not yet with its date, or celebrated). For a pet kept on
 * X Layer with the keepsakes deployed, each day's keepsake as the chain counts it: not yet (with the date it opens),
 * ready (made with the wallet that keeps the pet, after a confirm that says it can never be sold or moved), or made
 * (its page, exactly as the chain draws it). Nothing here changes how a pet thinks or plays.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { formatEther } from "viem";
import { MILESTONES } from "@lingxi/world";
import { dayText as date, freeLine } from "./freeDays";
import type { KeepsakeDay } from "@lingxi/chain";
import type { Pet } from "@lingxi/game";
import { useLang } from "../../i18n";
import { play } from "../../game/sound";
import { now } from "../../game/gameClock";
import { explorerTx } from "../../game/network";
import { useChain } from "../../game/chain";
import { useWorld } from "../../game/world";
import { makeOne, pageOf, readDays, useKeepsakes } from "../../game/keepsakes";
import { keepsakeProblem } from "../../game/paidProblem";
import { paidText } from "../passes/paidWords";
import "../family.css";
import "./keepsakes.css";

type Lang = "en" | "zh";

const WHAT: Record<KeepsakeDay, [string, string]> = {
  30: ["its 满月 page and a frame for the home", "满月纪念页和一个摆在家里的相框"],
  100: ["its 百日 page, a frame for the home and a 长命锁 to wear", "百日纪念页、摆在家里的相框和一把能戴的长命锁"],
  365: ["its 周岁 page and a frame for the home", "周岁纪念页和一个摆在家里的相框"],
};

/** A keepsake's page as the chain drew it, over the whole page. */
export function KeepsakePage({ id, onClose }: { id: bigint; onClose: () => void }) {
  const lang = useLang((s) => s.lang) === "zh" ? "zh" : "en";
  const L = (en: string, zh: string) => (lang === "zh" ? zh : en);
  const [svg, setSvg] = useState<string | null>(useKeepsakes.getState().pages[String(id)] ?? null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (svg) return;
    pageOf(id).then(setSvg, () => setFailed(true));
  }, [id, svg]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <div className="fam-modal" role="dialog" aria-modal="true" aria-labelledby="ks-page-h">
      <div className="fam-card ks-page-card">
        <h3 id="ks-page-h">{L(`Keepsake #${id}`, `纪念 #${id}`)}</h3>
        {svg ? (
          <img
            className="ks-page"
            src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
            alt={L("The keepsake's page, as X Layer draws it", "X Layer 画出的纪念页")}
            width={240}
            height={320}
          />
        ) : failed ? (
          <p className="small" role="status">
            {L(
              "The page couldn't be read from X Layer just now. Try again in a moment.",
              "暂时读不到这一页，请稍后再试。",
            )}
          </p>
        ) : (
          <p className="small thinking-dots" aria-live="polite">
            {L("Reading the page from X Layer", "正在从 X Layer 读取这一页")}
          </p>
        )}
        <p className="small">
          {L(
            "Drawn entirely on X Layer from the pet's save. It stays with whoever raised the pet: it cannot be sold or moved.",
            "完全由 X Layer 根据宠物的存档画出。它属于养大宠物的人：不能卖，也不能转走。",
          )}
        </p>
        <div className="row">
          <button type="button" className="btn primary" autoFocus onClick={() => (play("tap"), onClose())}>
            {L("Close", "关闭")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The confirm before a keepsake is made: what it is, what it costs, that it stays with the raiser for good. */
function MakeConfirm({
  pet,
  day,
  price,
  busy,
  step,
  onYes,
  onNo,
}: {
  pet: Pet;
  day: KeepsakeDay;
  price: bigint;
  busy: boolean;
  step: string;
  onYes: () => void;
  onNo: () => void;
}) {
  const lang = useLang((s) => s.lang) === "zh" ? "zh" : "en";
  const L = (en: string, zh: string) => (lang === "zh" ? zh : en);
  const name = MILESTONES.find((m) => m.day === day)?.name ?? { en: `day ${day}`, zh: `第 ${day} 天` };
  return createPortal(
    <div className="fam-modal" role="dialog" aria-modal="true" aria-labelledby="ks-make-h" aria-describedby="ks-make-p">
      <div className="fam-card">
        <h3 id="ks-make-h">{L(`Make ${pet.name}'s ${name.en} keepsake?`, `制作${pet.name}的${name.zh}纪念？`)}</h3>
        <p id="ks-make-p">
          {L(
            `X Layer draws ${WHAT[day][0]} from ${pet.name}'s latest save. ${formatEther(price)} OKB plus a small network fee.`,
            `X Layer 会根据${pet.name}最新的存档画出${WHAT[day][1]}。${formatEther(price)} OKB，另加一点网络费。`,
          )}
        </p>
        <p className="small">
          {L(
            "It is yours for good and cannot be sold or moved, even if the pet later changes hands. Each day is made once.",
            "它永远属于你，不能卖也不能转走，即使宠物以后换了主人。每一天只能做一次。",
          )}
        </p>
        {step && (
          <p className="small" role="status">
            {step}
          </p>
        )}
        <div className="row">
          <button type="button" className="btn primary" disabled={busy} onClick={onYes}>
            {busy
              ? L("Making…", "制作中……")
              : L(`Make it · ${formatEther(price)} OKB`, `制作 · ${formatEther(price)} OKB`)}
          </button>
          <button type="button" className="btn" disabled={busy} onClick={onNo}>
            {L("Not now", "先不了")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function KeepsakeChainRow({ pet }: { pet: Pet }) {
  const lang = useLang((s) => s.lang) as Lang;
  const L = (en: string, zh: string) => (lang === "zh" ? zh : en);
  const record = useChain((s) => s.record);
  const flags = useWorld((s) => s.world.flags);
  const kept = !!record && /^\d{1,20}$/.test(record.petId) && !pet.family;
  const on = kept;
  const days = useKeepsakes((s) => (record ? s.days[record.petId] : undefined));
  const reading = useKeepsakes((s) => (record ? s.reading[record.petId] : undefined));
  const [asking, setAsking] = useState<KeepsakeDay | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string; tx?: string } | null>(null);
  const [page, setPage] = useState<bigint | null>(null);
  useEffect(() => {
    if (on) void readDays(pet);
  }, [on, pet, record?.lastDay]);

  const at = now();
  const make = async (day: KeepsakeDay, price: bigint) => {
    play("tap");
    setBusy(true);
    setNote(null);
    try {
      const out = await makeOne(pet, day, price, (s) =>
        setStep(
          s === "wallet"
            ? L("Opening your wallet on X Layer…", "正在 X Layer 上打开钱包……")
            : L("Confirm in your wallet.", "请在钱包里确认。"),
        ),
      );
      play("success");
      setAsking(null);
      setNote({
        ok: true,
        tx: out.tx,
        text: L(
          `Keepsake #${out.id} is made. Its frame is on the Decorate shelf${day === 100 ? " and the 长命锁 is in the wardrobe" : ""}.`,
          `纪念 #${out.id} 做好了。相框在「布置」里${day === 100 ? "，长命锁在衣橱里" : ""}。`,
        ),
      });
      setPage(out.id);
    } catch (e) {
      play("error");
      setAsking(null);
      setNote({ ok: false, text: paidText(keepsakeProblem(e), lang) });
    }
    setBusy(false);
    setStep("");
  };

  const txLink = note?.tx ? explorerTx(note.tx) : null;
  const askingPrice = asking !== null ? (days?.find((d) => d.day === asking)?.price ?? null) : null;
  return (
    <section className="chainpanel ks-row" aria-labelledby="ks-row-h">
      <p className="label" id="ks-row-h">
        {L("Growing-up days", "成长纪念")}
      </p>
      <ul className="ks-days">
        {MILESTONES.map((m) => {
          const chain = on ? days?.find((d) => d.day === m.day) : undefined;
          const ready = !!chain && chain.made === null && chain.readyAt * 1000 <= at;
          const saved = !!record && record.lastDay >= m.day;
          return (
            <li key={m.day} className={`ks-day${chain?.made ? " is-made" : ready ? " is-ready" : ""}`}>
              <span className="ks-day-name">
                <b>{m.name.zh}</b>
                <span className="small">{L(m.name.en, `第 ${m.day} 天`)}</span>
              </span>
              <span className="small ks-free">{freeLine(m, pet.bornAt, flags ?? [], at, lang)}</span>
              {on && (
                <span className="ks-chain">
                  {!chain ? (
                    <span className="small thinking-dots">{L("Reading X Layer", "正在读取 X Layer")}</span>
                  ) : chain.made !== null ? (
                    <button type="button" className="btn" onClick={() => (play("tap"), setPage(chain.made))}>
                      {L(`See keepsake #${chain.made}`, `看纪念 #${chain.made}`)}
                    </button>
                  ) : !ready ? (
                    <span className="small">
                      {L(
                        `Keepsake opens on X Layer ${date(chain.readyAt * 1000, lang)}`,
                        `纪念在 X Layer 上 ${date(chain.readyAt * 1000, lang)} 开放`,
                      )}
                    </span>
                  ) : (
                    <>
                      {!saved && !record?.device && (
                        <span className="small">
                          {L(
                            "Save today first: the page is drawn from a save of this day or later.",
                            "先存一次今天：纪念页要用这一天或之后的存档来画。",
                          )}
                        </span>
                      )}
                      <button
                        type="button"
                        className="btn primary"
                        disabled={busy}
                        onClick={() => (play("tap"), setNote(null), setAsking(m.day as KeepsakeDay))}
                      >
                        {L(
                          `Make the keepsake · ${formatEther(chain.price)} OKB`,
                          `制作纪念 · ${formatEther(chain.price)} OKB`,
                        )}
                      </button>
                    </>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {on && reading === "error" && !days && (
        <p className="small" role="status">
          {L("The keepsakes couldn't be read just now. ", "暂时读不到纪念。")}
          <button type="button" className="link" onClick={() => void readDays(pet)}>
            {L("Try again", "再试一次")}
          </button>
        </p>
      )}
      {!kept && !pet.family && (
        <p className="small">
          {L(
            `Kept on X Layer, each of ${pet.name}'s days can also be made into a keepsake: a page drawn on chain, a frame for the home, and on 百日 a 长命锁.`,
            `存在 X Layer 上以后，${pet.name}的每个纪念日都可以做成纪念：链上画出的纪念页、摆在家里的相框，百日还有长命锁。`,
          )}
        </p>
      )}
      {note && (
        <p className={`small ks-note ${note.ok ? "ok" : "bad"}`} role={note.ok ? "status" : "alert"}>
          {note.text}{" "}
          {txLink && (
            <a href={txLink} target="_blank" rel="noopener noreferrer">
              {L("See the transaction", "查看交易")}
            </a>
          )}
        </p>
      )}
      {asking !== null && askingPrice !== null && (
        <MakeConfirm
          pet={pet}
          day={asking}
          price={askingPrice}
          busy={busy}
          step={step}
          onYes={() => void make(asking, askingPrice)}
          onNo={() => (play("tap"), setAsking(null))}
        />
      )}
      {page !== null && <KeepsakePage id={page} onClose={() => setPage(null)} />}
    </section>
  );
}
