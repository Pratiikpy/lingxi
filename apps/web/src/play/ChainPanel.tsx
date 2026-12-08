/** The pet's on-chain twin: hatch it, save each day (by hand or automatically), let a friend sit it, and open the proof page. */

import { ruleSkillIds } from "@lingxi/game";
import { useEffect, useState } from "react";
import type { Pet } from "@lingxi/game";
import { FIRST_LESSON_QUEST } from "@lingxi/world";
import { useLang, useT, type Key } from "../i18n";
import { autoGasLow, autoStatus, deployment, explorerTx, mindKey, useChain, type ChainRecord } from "../game/chain";
import { relayAvailable } from "../game/api";
import { SelfTape } from "./SelfTape";
import { play } from "../game/sound";
import { NameClaim } from "./NameClaim";
import { useGame } from "../game/store";
import { SEND_LIMITS, TooBig, checkSize, sizeNote } from "../game/sendSize";
import { now } from "../game/gameClock";
import { allStatuses } from "../game/quests";
import { useWorld } from "../game/world";
import { DeviceKept } from "./DeviceKept";
import { API_BASE } from "../game/apiBase";
import { REJECTED } from "../game/chainRefusals";
import { deferredPanel } from "./Lazy";
import { useOnline } from "./useOnline";
import { zhText } from "../i18n/spaced";

// founder eggs (plan 47 A3): their code arrives only for a deployment that has them
const foundersHere = () => !!(deployment as { founderEggs?: string } | undefined)?.founderEggs;
// HB3-1: where there are founder eggs the X Layer card shows these on every Pet sheet, so their code is fetched in the
// warm-up (the card waited 1.5 s for them, then its Keep button jumped 48 px)
const FounderKeep = deferredPanel(() => import("./founders/FounderUse").then((x) => x.FounderKeep), {
  warm: foundersHere(),
});
const FounderMark = deferredPanel(() => import("./founders/FounderUse").then((x) => x.FounderMark), {
  warm: foundersHere(),
});

const ERR: Record<string, Key> = {
  noWallet: "chain.noWallet",
  noAccount: "chain.noWallet",
  alreadySaved: "chain.alreadySaved",
  cannotReceive: "chain.cannotReceive",
  notThisPet: "chain.notThisPet",
  notKeeping: "chain.notKeeping",
  revertedOnChain: "chain.revertedOnChain",
  hatchPending: "chain.hatchPending",
  sentPending: "chain.sentPending",
  sentStill: "chain.sentStill",
  tapeStepDone: "chain.tapeStepDone",
  hatchUnchecked: "chain.hatchUnchecked",
  badAddress: "sit.badAddress",
  badDays: "sit.badDays",
  selfSitter: "sit.self",
  // what the relayer answers (services/api relayGate.ts and relayer.ts)
  busy: "relay.busy",
  budget: "relay.budget",
  budgetHour: "relay.budgetHour",
  relayLow: "relay.relayLow",
  newcomer: "relay.newcomer",
  lifetime: "relay.lifetime",
  notKeeper: "relay.notKeeper",
  chainUnread: "relay.chainUnread",
  unsigned: "relay.signature",
  expired: "relay.signature",
  replayed: "relay.signature",
  badSignature: "relay.signature",
  offline: "relay.offline",
  // what keeping a pet for free answers (services/api sponsor.ts, game/chain.ts keepFree)
  "free.off": "free.off",
  "free.invalid": "free.invalid",
  "free.expired": "free.expired",
  "free.badSignature": "free.badSignature",
  "free.had": "free.had",
  "free.busy": "free.busy",
  "free.network": "free.network",
  "free.budget": "free.budget",
  "free.relayLow": "free.relayLow",
  "free.error": "free.error",
  "free.notOurs": "free.notOurs",
  "free.noGas": "free.noGas",
};

/**
 * The words for a failed write: its own when it has them; a turn-down in the wallet as nothing signed, as every paid
 * screen says it (HB7-3); else that it did not go through.
 */
export const panelError = (error: string): Key =>
  ERR[error] ?? (REJECTED.test(error) ? "chain.rejected" : "chain.failed");

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const dateOf = (sec: number, lang: string) =>
  new Date(sec * 1000).toLocaleDateString(lang === "zh" ? "zh-CN" : "en", { month: "short", day: "numeric" });

export function ChainPanel({ pet }: { pet: Pet }) {
  const t = useT();
  const lang = useLang((s) => s.lang);
  // asking a friend to sit is a transaction on X Layer: offline the form waits, and says why
  const online = useOnline();
  const {
    record,
    busy,
    error,
    keep,
    saveToday,
    updateMind,
    exportLog,
    enableAuto,
    endSitting,
    sitWith,
    freeOn,
    checkFree,
    keepFree,
  } = useChain();
  // keeping for free opens once the player has really played: the first lesson taught (H4); read at each render, which
  // the world store triggers when a quest is handed in
  useWorld((s) => s.world);
  // B9: the first-lesson quest by what it asks for (it was read as q09, the shop quest)
  const firstLessonDone = allStatuses()[FIRST_LESSON_QUEST] === "done";
  useEffect(() => {
    if (freeOn === null) void checkFree();
  }, [freeOn, checkFree]);
  const say = useGame((s) => s.say);
  const [friend, setFriend] = useState("");
  const [days, setDays] = useState(3);
  const [lowGas, setLowGas] = useState(false);
  const auto = autoStatus(record, now());
  const lastTxLink = record?.lastTx ? explorerTx(record.lastTx) : null;
  useEffect(() => {
    if (auto === "off") return;
    let live = true;
    autoGasLow().then(
      (low) => live && setLowGas(low),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [auto, record?.lastTx]);
  if (!deployment) return null;
  const busyText =
    busy === "connecting"
      ? t("chain.connecting")
      : busy === "hatching"
        ? t("chain.hatching")
        : busy === "saving"
          ? t("chain.saving")
          : busy === "taping"
            ? t("chain.taping")
            : busy === "auto"
              ? t("auto.saving")
              : null;
  const mindBehind =
    record &&
    (record.brainKey ?? mindKey([])) !== mindKey(pet.lessons, pet.instincts, pet.outside, ruleSkillIds(pet.growth));
  // kept, but the move onto its own instinct circuit did not finish (A20): it has not learned anything, so say what is left
  const instinctsBehind =
    mindBehind && !!pet.instincts && pet.lessons.length === 0 && (record.brainKey ?? mindKey([])) === mindKey([]);
  // a founder egg's refusal is said by the founder part of this panel, in its own words (plan 47 A3)
  const err = error && !error.startsWith("founder.") ? t(panelError(error)) : null;
  // a friend's pet: the sitter may save its day (PetRegistry lets the named sitter), and nothing else here
  if (pet.sitting || pet.away)
    return (
      <SitterPanel
        pet={pet}
        record={record}
        lang={lang}
        busy={busy}
        busyText={busyText}
        err={err}
        onSave={() => saveToday(pet, () => (play("success"), say("saved")))}
      />
    );
  return (
    <div className="chainpanel onchain">
      <p className="label">{t("chain.title")}</p>
      {record ? (
        <>
          <div className="chain-row">
            <b>{t("chain.id", { id: record.petId })}</b>
            <span>{record.lastDay ? t("chain.saved", { n: record.lastDay }) : t("chain.never")}</span>
          </div>
          <div className="row">
            <button
              type="button"
              className="btn primary"
              disabled={busy !== "idle"}
              onClick={() => (play("tap"), saveToday(pet, () => (play("success"), say("saved"))))}
              data-hint="keep"
            >
              {t("chain.save")}
            </button>
            <a className="btn" href={`verify.html#${record.petId}`}>
              {t("chain.verify")}
            </a>
            <a
              className="btn"
              download={`lingxi-pet-${record.petId}-log.json`}
              href={URL.createObjectURL(new Blob([exportLog(pet) ?? "{}"], { type: "application/json" }))}
            >
              {t("chain.download")}
            </a>
          </div>
          {foundersHere() && <FounderMark pet={pet} record={record} />}
          <PublishDiary pet={pet} petId={record.petId} log={exportLog(pet)} />
          <NameClaim pet={pet} record={record} />
          {record.device ? (
            <DeviceKept pet={pet} lowGas={lowGas} />
          ) : (
            <>
              <div className="keeping">
                <p className="label">{t("auto.title")}</p>
                {auto === "off" ? (
                  <>
                    <p className="small">{t("auto.pitch", { name: pet.name })}</p>
                    <button
                      type="button"
                      className="btn primary"
                      disabled={busy !== "idle"}
                      onClick={() => (play("tap"), enableAuto(pet))}
                    >
                      {t("auto.on")}
                    </button>
                  </>
                ) : (
                  <>
                    {/* auto is on only while autoUntil is set (autoStatus), so the date is always there to show */}
                    {record.autoUntil !== undefined && (
                      <p className="small">
                        {t(auto === "ending" ? "auto.ending" : "auto.until", { date: dateOf(record.autoUntil, lang) })}
                      </p>
                    )}
                    {lowGas && <p className="err">{t("auto.lowGas")}</p>}
                    <div className="row">
                      {(auto === "ending" || lowGas) && (
                        <button
                          type="button"
                          className="btn primary"
                          disabled={busy !== "idle"}
                          onClick={() => (play("tap"), enableAuto(pet))}
                        >
                          {t("auto.renew")}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn"
                        disabled={busy !== "idle"}
                        onClick={() => (play("tap"), endSitting(pet))}
                      >
                        {t("auto.off")}
                      </button>
                    </div>
                  </>
                )}
              </div>
              <div className="keeping">
                <p className="label">{t("sit.title")}</p>
                {record.sitter && record.sitter.until * 1000 > now() ? (
                  <>
                    <p className="small">
                      {t("sit.now", { who: short(record.sitter.who), date: dateOf(record.sitter.until, lang) })}
                    </p>
                    <button
                      type="button"
                      className="btn"
                      disabled={busy !== "idle"}
                      onClick={() => (play("tap"), endSitting(pet))}
                    >
                      {t("sit.end")}
                    </button>
                  </>
                ) : (
                  <form
                    className="sit-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      play("tap");
                      void sitWith(pet, friend.trim(), days).then((ok) => ok && (setFriend(""), play("success")));
                    }}
                  >
                    <p className="small">{t("sit.pitch", { name: pet.name })}</p>
                    <label className="sr" htmlFor="sit-who">
                      {t("sit.who")}
                    </label>
                    <input
                      id="sit-who"
                      className="input mono"
                      placeholder="0x…"
                      value={friend}
                      onChange={(e) => setFriend(e.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <div className="row">
                      <label className="small" htmlFor="sit-days">
                        {t("sit.days")}
                      </label>
                      <select
                        id="sit-days"
                        className="input"
                        value={days}
                        onChange={(e) => setDays(Number(e.target.value))}
                      >
                        {[1, 3, 7, 14, 30].map((d) => (
                          <option key={d} value={d}>
                            {d === 1 ? t("sit.day1") : t("sit.dayN", { n: d })}
                          </option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        className="btn primary"
                        disabled={busy !== "idle" || !friend.trim() || !online}
                      >
                        {t("sit.go")}
                      </button>
                    </div>
                    {!online && <p className="small sit-offline">{t("sit.offline")}</p>}
                    {auto !== "off" && <p className="small">{t("sit.pausesAuto")}</p>}
                  </form>
                )}
              </div>
            </>
          )}
          {mindBehind && (
            <div className="mind-behind">
              <p className="small">
                {t(instinctsBehind ? "chain.instinctsBehind" : "chain.mindBehind", { name: pet.name })}
              </p>
              {relayAvailable() && (
                <button
                  type="button"
                  className="btn primary"
                  disabled={busy !== "idle"}
                  onClick={() => (play("tap"), updateMind(pet))}
                >
                  {t("chain.updateMind")}
                </button>
              )}
            </div>
          )}
          {/* stays mounted after it succeeds (when the mind is no longer behind) so its result can be read */}
          {!pet.family && <SelfTape pet={pet} behind={!!mindBehind} />}
          {lastTxLink && (
            <a className="small" href={lastTxLink} target="_blank" rel="noopener noreferrer">
              {t("chain.tx")}
            </a>
          )}
        </>
      ) : pet.family ? (
        <p className="small">{t("chain.childOff", { name: pet.name })}</p>
      ) : (
        <>
          <p className="small">{t("chain.pitch", { name: pet.name })}</p>
          {foundersHere() && <FounderKeep pet={pet} />}
          {freeOn && firstLessonDone ? (
            <>
              <p className="small">{t("free.pitch", { name: pet.name })}</p>
              <button
                type="button"
                className="btn primary"
                disabled={busy !== "idle"}
                onClick={() => (play("tap"), keepFree(pet))}
                data-hint="keep"
              >
                {t("free.keep", { name: pet.name })}
              </button>
              <p className="small">{t("free.orWallet")}</p>
              <button type="button" className="btn" disabled={busy !== "idle"} onClick={() => (play("tap"), keep(pet))}>
                {t("chain.keep", { name: pet.name })}
              </button>
            </>
          ) : (
            <>
              {freeOn && <p className="small">{t("free.later")}</p>}
              <p className="small">{t("chain.cost")}</p>
              <button
                type="button"
                className="btn primary"
                disabled={busy !== "idle"}
                onClick={() => (play("tap"), keep(pet))}
                data-hint="keep"
              >
                {t("chain.keep", { name: pet.name })}
              </button>
            </>
          )}
        </>
      )}
      {busyText && (
        <p className="small thinking-dots" aria-live="polite">
          {busyText}
        </p>
      )}
      {err && (
        <p className="err" role="alert">
          {err}
        </p>
      )}
    </div>
  );
}

const DIARY_BASE = API_BASE;

/** Z1: put the diary on the pet's public page. The server keeps it only if it matches the log hash saved on chain. */
function PublishDiary({ pet, petId, log }: { pet: Pet; petId: string; log: string | null }) {
  const lang = useLang((s) => s.lang) as "en" | "zh";
  const L = (en: string, zh: string) => (lang === "zh" ? zh : en);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  if (!DIARY_BASE || !log) return null;
  const words = (JSON.parse(log) as { words: number[] }).words.length;
  return (
    <div className="publish-diary">
      <p className="small">
        {L(
          `Put ${pet.name}'s diary on its public page, so anyone can read what its saved days were like. It is accepted only if it matches the log fingerprint saved on X Layer.`,
          zhText`把${pet.name}的日记放到它的公开页面上，谁都能读到它保存过的日子。只有和 X Layer 上保存的日志指纹一致才会被接受。`,
        )}
      </p>
      <button
        type="button"
        className="btn"
        disabled={busy || !words}
        onClick={async () => {
          setBusy(true);
          setNote("");
          try {
            // measured before it leaves: a diary over the page's limit is never sent
            checkSize(log, SEND_LIMITS.logBodyBytes, { unit: "words", have: words, most: SEND_LIMITS.logWords });
            const r = await fetch(`${DIARY_BASE}/api/pets/${petId}/log`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: log,
              signal: AbortSignal.timeout(20000),
            });
            const j = (await r.json()) as { ok: boolean; beats?: number; reason?: string };
            play(j.ok ? "success" : "error");
            setNote(
              j.ok
                ? L(
                    `Published: ${j.beats} moments, checked against the chain. Its page shows them now.`,
                    zhText`已发布：${j.beats} 个时刻，已对照链上核对。它的页面现在会显示。`,
                  )
                : j.reason === "mismatch"
                  ? L(
                      "It doesn't match what is saved on chain yet. Save today first, then publish.",
                      "和链上保存的还对不上。请先保存今天，再发布。",
                    )
                  : j.reason === "older"
                    ? L("A longer diary is already on its page.", "它的页面上已经有更长的日记了。")
                    : j.reason === "tooLong"
                      ? L(
                          `This diary has more moments than ${pet.name} has lived on X Layer, so it wasn't kept.`,
                          zhText`这本日记的时刻比${pet.name}在 X Layer 上活过的还多，所以没有收下。`,
                        )
                      : j.reason === "busy"
                        ? L(
                            "Enough diaries have been published from here today. Try again tomorrow.",
                            "今天从这里发布的日记已经够多了，明天再试。",
                          )
                        : j.reason === "full"
                          ? L(
                              "The diary shelf is full just now, so nothing was kept. Try again later.",
                              "日记架暂时满了，什么都没有收下。请稍后再试。",
                            )
                          : L("That didn't go through. Try again later.", "没有成功，请稍后再试。"),
            );
          } catch (e) {
            play("error");
            setNote(
              e instanceof TooBig
                ? L(
                    `The diary is too long to publish in one go ${sizeNote(e, lang)}. Nothing was sent.`,
                    zhText`日记太长，一次发布不了${sizeNote(e, lang)}。什么都没有发出去。`,
                  )
                : L("That didn't go through. Try again later.", "没有成功，请稍后再试。"),
            );
          }
          setBusy(false);
        }}
      >
        {busy ? L("Publishing…", "发布中……") : L("Publish its diary", "发布日记")}
      </button>
      {note && (
        <p className="small" role="status">
          {note}
        </p>
      )}
    </div>
  );
}

/**
 * A friend's pet, or one away: the sitter may save its day (PetRegistry lets the named sitter), and nothing else here;
 * a pet away saves when it is home.
 */
function SitterPanel({
  pet,
  record,
  lang,
  busy,
  busyText,
  err,
  onSave,
}: {
  pet: Pet;
  record: ChainRecord | null;
  lang: string;
  busy: string;
  busyText: string | null | undefined;
  err: string | null;
  onSave: () => unknown;
}) {
  const t = useT();
  return (
    <div className="chainpanel onchain">
      <p className="label">{t("chain.title")}</p>
      {record && pet.sitting ? (
        <>
          <div className="chain-row">
            <b>{t("chain.id", { id: record.petId })}</b>
            <span>{record.lastDay ? t("chain.saved", { n: record.lastDay }) : t("chain.never")}</span>
          </div>
          <p className="small">
            {lang === "zh"
              ? "如果主人把你的钱包设为了照看人，你可以帮它存今天的档。"
              : "If its owner named your wallet as its sitter on chain, you can save its day."}
          </p>
          <button
            type="button"
            className="btn primary"
            disabled={busy !== "idle"}
            onClick={() => (play("tap"), onSave())}
          >
            {t("chain.save")}
          </button>
          {busyText && (
            <p className="small thinking-dots" aria-live="polite">
              {busyText}
            </p>
          )}
          {err && <p className="small sp-warn">{err}</p>}
        </>
      ) : (
        <p className="small">
          {pet.away
            ? lang === "zh"
              ? "它不在家，回来后再存档。"
              : "It is away; saving waits until it is home."
            : lang === "zh"
              ? "它还不在链上，这要由它的主人来做。"
              : "It isn't on chain yet; that is for its owner to do."}
        </p>
      )}
    </div>
  );
}
