/**
 * Row V, the village pet (BUILD-STATUS 399): the board on the green (room 49, the clearing). Monday to Friday a player
 * proposes a lesson with the rule builder; Saturday and Sunday every voter key votes once, and a vote for a pet kept on
 * X Layer may be signed by its keeper too (verified); at Sunday 20:00 Beijing time the winner joins Sprout's brain,
 * taped out on X Layer and recorded in VillageBook. The board shows the week, this device's place in it, Sprout's
 * lessons, its brain in the circuit toy, and every closed week with its proofs.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useReducedMotion } from "motion/react";
import { type Rule, compileProgram, fastBrain, stateBits } from "@lingxi/brain";
import { type Pet, VILLAGE_LESSONS, createPet, villageProgram } from "@lingxi/game";
import { MINT } from "@lingxi/art";
import { useLang } from "../i18n";
import { play } from "../game/sound";
import { noteEvent } from "../game/tally";
import { noteVillageDay } from "../game/villageDays";
import { recordOf, relaySignerFor } from "../game/chain";
import { inTelegram } from "../game/telegram";
import { errorText } from "../game/errorText";
import { API_BASE } from "../game/apiBase";
import { explorerTx } from "../game/network";
import { askLive } from "../game/toyLive";
import {
  type VillageRefusal,
  type VillageView,
  type VillageWeek,
  proposeLesson,
  readVillage,
  readVillageHistory,
  sayHello,
  villageAvailable,
  voteFor,
} from "../game/village";
import { CircuitToy } from "./CircuitToy";
import { Chips } from "./parts";
import { chipsFor } from "./ruleText";
import { Builder } from "./teach/Ways";
import "./village.css";
import { zhText } from "../i18n/spaced";

/** The village pet's name in each language. */
export const SPROUT = { en: "Sprout", zh: "小苗" } as const;

/** How long the board waits before asking again while a week is being closed. */
const CLOSING_ASK_MS = 15_000;
/** How often an open board reads the counts again. */
const OPEN_ASK_MS = 20_000;

function until(ms: number, zh: boolean): string {
  const m = Math.max(0, Math.round(ms / 60_000));
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const min = m % 60;
  if (zh) return d > 0 ? zhText`${d} 天 ${h} 小时` : h > 0 ? zhText`${h} 小时 ${min} 分` : zhText`${min} 分钟`;
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${min}m` : `${min}m`;
}

const REFUSAL: Record<VillageRefusal, { en: string; zh: string }> = {
  offline: { en: "Lingxi's server could not be reached. Try again in a moment.", zh: "连不上灵犀的服务器，稍后再试。" },
  busy: { en: "The board is busy. Try again in a minute.", zh: "公告板有点忙，一分钟后再试。" },
  invalid: { en: "That lesson cannot be read. Build it again.", zh: "这条课读不懂，重新搭一次。" },
  expired: { en: "That took too long to send. Try again.", zh: "发送太慢了，再试一次。" },
  badSignature: { en: "The signature did not check out. Try again.", zh: "签名没对上，再试一次。" },
  badKeeper: { en: "The keeper's signature did not check out.", zh: "照顾者的签名没对上。" },
  replayed: { en: "That was already sent.", zh: "这个已经发过了。" },
  wrongAct: { en: "That cannot be done on the board now.", zh: "现在公告板上不能这样做。" },
  wrongWeek: { en: "The week changed. The board is refreshed.", zh: "新的一周开始了，公告板已刷新。" },
  newKeysToday: {
    en: "Too many new voters joined from your network today. Try tomorrow.",
    zh: "今天从你的网络加入的新投票人太多了，明天再试。",
  },
  notKeeper: {
    en: "X Layer says that wallet does not keep this pet. Vote without the mark, or use its keeper's wallet.",
    zh: "X Layer 显示这个钱包没有照顾这只宠物。可以不加标记投票，或用它照顾者的钱包。",
  },
  noChain: {
    en: "The server cannot read X Layer right now, so it cannot mark votes.",
    zh: "服务器现在读不了 X Layer，暂时不能标记投票。",
  },
  chainUnread: { en: "X Layer did not answer. Try again in a moment.", zh: "X Layer 没有回应，稍后再试。" },
  notProposing: { en: "Proposals are closed for this week.", zh: "本周的提议已经截止。" },
  notVoting: { en: "Voting is not open now.", zh: "现在不能投票。" },
  unknown: { en: "The board has not met you yet. Open it again.", zh: "公告板还不认识你，重新打开一次。" },
  tooMany: { en: "You have made your two proposals this week.", zh: "本周你已经提了两条。" },
  full: { en: "The board is full this week: 40 proposals.", zh: "本周公告板满了：40 条提议。" },
  duplicate: {
    en: `${SPROUT.en} already knows that, or someone proposed it this week. Vote for theirs.`,
    zh: zhText`${SPROUT.zh}已经会了，或本周有人提过了。给那条投票吧。`,
  },
  tooBig: { en: `That would make ${SPROUT.en}'s brain too big.`, zh: zhText`这会让${SPROUT.zh}的大脑太大。` },
  tooNew: {
    en: "Your vote counts two days after you first open the board.",
    zh: "第一次打开公告板两天后，你的票才算数。",
  },
  voted: { en: "You have voted this week.", zh: "本周你已经投过票了。" },
  petVoted: { en: "That pet's verified vote is already in this week.", zh: "这只宠物本周已经投过一张认证票。" },
  noProposal: { en: "That proposal is not on the board.", zh: "公告板上没有这条提议。" },
  already: { en: "You have done that for Sprout today.", zh: "今天你已经为小苗做过了。" },
};

/** Sprout as the toy draws it: the gentle line, its brain this week's. */
function useSprout(lessons: readonly Rule[]) {
  const zh = useLang((s) => s.lang) === "zh";
  return useMemo(() => {
    const program = villageProgram(lessons);
    const brain = { fast: fastBrain(compileProgram(program)), nState: stateBits(program), program };
    const pet = createPet({ name: zh ? SPROUT.zh : SPROUT.en, line: "gentle", now: 0, tzOffsetMin: 0, brain });
    return { program, brain, pet };
  }, [lessons, zh]);
}

export function VillageBoard({ pet }: { pet: Pet }) {
  const zh = useLang((s) => s.lang) === "zh";
  const L = (en: string, ziw: string) => (zh ? ziw : en);
  const reduce = useReducedMotion() ?? false;
  const [view, setView] = useState<VillageView | null>(null);
  const [history, setHistory] = useState<VillageWeek[] | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; good?: boolean } | null>(null);
  const [draft, setDraft] = useState<Rule | null>(null);
  const [building, setBuilding] = useState(false);
  const record = recordOf(pet);
  // inside Telegram there is no wallet, so a vote is unmarked unless the player asks for the mark (which hands over to
  // a browser when this device's own key does not keep the pet)
  const [verify, setVerify] = useState(!!record && !inTelegram());
  const serverless = !villageAvailable();

  const load = useCallback(async () => {
    const [v, h] = await Promise.all([readVillage(), readVillageHistory()]);
    setView(v);
    setHistory(h);
    setState(v ? "ready" : "error");
    return v;
  }, []);

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () =>
      void load().then((v) => {
        if (!live || !v) return;
        // the first look introduces this device's voter key, so it may vote two days later
        if (!serverless && !v.me?.seen && v.phase !== "closed")
          void sayHello(v.week).then((r) => {
            if (live && r.ok) void load();
          });
        // while the week is being closed, the board asks again until Sprout has learned; otherwise it keeps the counts
        // fresh while it is open and on screen
        timer = setTimeout(
          () => (document.visibilityState === "visible" ? read() : (timer = setTimeout(read, OPEN_ASK_MS))),
          v.phase === "closed" && !v.learned ? CLOSING_ASK_MS : OPEN_ASK_MS,
        );
      });
    read();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [load, serverless]);

  const sprout = useSprout(view?.lessons ?? []);
  const say = (r: { ok: boolean; reason?: VillageRefusal }, good: string) => {
    if (r.ok) {
      play("success");
      setNote({ text: good, good: true });
    } else {
      play("error");
      const words = REFUSAL[r.reason ?? "invalid"];
      setNote({ text: zh ? words.zh : words.en });
    }
  };

  const propose = async () => {
    if (!view || !draft) return;
    setBusy(true);
    setNote(null);
    const r = await proposeLesson(view.week, draft);
    say(r, L("Proposed. Voting opens on Saturday.", "已提议。周六开始投票。"));
    if (r.ok) {
      noteEvent("village-proposed");
      noteVillageDay({ proposed: draft });
      setDraft(null);
      setBuilding(false);
    }
    await load();
    setBusy(false);
  };

  const vote = async (proposal: string) => {
    if (!view) return;
    setBusy(true);
    setNote(null);
    try {
      const kept = verify && record ? { petId: record.petId, signer: await relaySignerFor(record.petId) } : undefined;
      const r = await voteFor(view.week, proposal, kept);
      if (r.ok) {
        noteEvent("village-voted");
        const rule = view.proposals.find((p) => p.id === proposal)?.rule;
        if (rule) noteVillageDay({ voted: rule });
      }
      say(
        r,
        r.ok && r.verified
          ? L(`Voted, marked verified as ${pet.name}'s keeper.`, zhText`已投票，并以${pet.name}照顾者的身份认证。`)
          : L("Voted. Thank you.", "已投票，谢谢。"),
      );
    } catch (e) {
      // the wallet was closed or declined, or there is none here (Telegram): nothing was sent
      play("error");
      setNote({
        text:
          errorText(e) === "noWallet"
            ? L(
                "A verified vote is signed by your wallet, which opens in a browser. Untick the mark to vote here, or carry your pets to the browser.",
                "认证票要用你的钱包签名，钱包只能在浏览器里打开。取消勾选就能在这里投票，或者把宠物带到浏览器。",
              )
            : L("The wallet did not sign, so no vote was sent.", "钱包没有签名，所以没有投出票。"),
      });
    }
    await load();
    setBusy(false);
  };

  if (state === "loading") return <p className="village-note">{L("Reading the board…", "正在读公告板…")}</p>;
  if (state === "error" || !view)
    return (
      <div className="village-note" role="alert">
        <p>{L("The board could not be read.", "公告板读不出来。")}</p>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setState("loading");
            void load();
          }}
        >
          {L("Try again", "再试一次")}
        </button>
      </div>
    );

  const me = view.me;
  const mine = (id: string) => me?.proposed.includes(id) ?? false;
  const canVoteAt = me?.votesFrom ?? null;
  const tooNew = canVoteAt !== null && canVoteAt > view.now;
  // a voter key met past its network's three new voters today may care for Sprout but not propose or vote yet
  const capped = !!me?.capped;
  const left = 2 - (me?.proposed.length ?? 0);
  const name = zh ? SPROUT.zh : SPROUT.en;
  const ranked = view.proposals.slice().sort((a, b) => b.votes - a.votes || b.verified - a.verified || a.at - b.at);

  return (
    <div className="village">
      <header className="village-week">
        {/* B3: the week by its days, as a player counts them (its code, 2026-W49, is the tally file's name) */}
        <p className="eyebrow" title={view.label}>
          {L(
            `This week · ${weekSpan(view.opened, view.closes, false)}`,
            zhText`本周 · ${weekSpan(view.opened, view.closes, true)}`,
          )}
        </p>
        <p className="village-phase">
          {view.phase === "propose"
            ? L(
                `Proposals close in ${until(view.votes - view.now, false)}. Then everyone votes.`,
                zhText`提议还有 ${until(view.votes - view.now, true)} 截止，然后大家投票。`,
              )
            : view.phase === "vote"
              ? L(
                  `Voting closes in ${until(view.closes - view.now, false)}.`,
                  zhText`投票还有 ${until(view.closes - view.now, true)} 截止。`,
                )
              : view.learned
                ? L(
                    `Voting has closed and ${name} has learned this week's winner. A new week opens on Monday.`,
                    zhText`投票已截止，${name}已经学会了这周的第一名。周一开始新的一周。`,
                  )
                : L(
                    `Voting has closed. ${name} is learning this week's winner now.`,
                    zhText`投票已截止，${name}正在学这周的第一名。`,
                  )}
        </p>
        <p className="village-how">
          {L(
            `Each week the town votes on one lesson for ${name}; when voting closes, the winner joins its brain.`,
            zhText`每周全镇投票选一条课教${name}，投票截止时，第一名就写进它的大脑。`,
          )}
        </p>
      </header>

      {serverless && (
        <p className="village-msg">
          {L(
            `This is the on-chain copy of the game, so the board is read only here. Open lingxi.knole.me to propose and vote for what ${SPROUT.en} learns.`,
            zhText`这是游戏的链上副本，公告板在这里只能看。打开 lingxi.knole.me 来提议和投票，决定${SPROUT.zh}学什么。`,
          )}
        </p>
      )}
      {note && (
        <p className={`village-msg${note.good ? " is-good" : ""}`} role="status">
          {note.text}
        </p>
      )}

      {capped && !serverless && view.phase !== "closed" && (
        <p className="village-msg">{REFUSAL.newKeysToday[zh ? "zh" : "en"]}</p>
      )}
      {view.phase === "propose" && !serverless && !capped && (
        <section className="village-propose" aria-label={L("Propose a lesson", "提议一条课")}>
          {left <= 0 ? (
            <p className="small">{REFUSAL.tooMany[zh ? "zh" : "en"]}</p>
          ) : draft ? (
            <div className="village-draft">
              <p className="label">{L(`Teach ${name}:`, zhText`教${name}：`)}</p>
              <div className="rule-preview">
                <Chips {...chipsFor(sprout.program, draft, zh ? "zh" : "en")} />
              </div>
              <div className="village-row">
                <button type="button" className="btn primary" disabled={busy} onClick={() => void propose()}>
                  {busy ? L("Sending…", "发送中…") : L("Propose to the village", "提议给村子")}
                </button>
                <button type="button" className="btn" disabled={busy} onClick={() => setDraft(null)}>
                  {L("Change it", "改一改")}
                </button>
              </div>
            </div>
          ) : building ? (
            <Builder name={name} onPropose={setDraft} submit={L("Look at it", "看一看")} />
          ) : (
            <button type="button" className="btn primary" onClick={() => setBuilding(true)}>
              {L(
                `Propose a lesson for ${name} (${left} left this week)`,
                zhText`给${name}提一条课（本周还能提 ${left} 条）`,
              )}
            </button>
          )}
        </section>
      )}

      <section aria-label={L("This week's proposals", "本周的提议")}>
        <h3 className="village-h">{L("This week's proposals", "本周的提议")}</h3>
        {ranked.length === 0 ? (
          <p className="small">
            {view.phase === "propose"
              ? L("No proposals yet. Be the first.", "还没有提议，来提第一条吧。")
              : L(
                  `No one proposed this week, so ${name} keeps its brain.`,
                  zhText`本周没有人提议，${name}的大脑不变。`,
                )}
          </p>
        ) : (
          <ol className="village-list">
            {ranked.map((p) => {
              const votedThis = me?.voted?.proposal === p.id;
              return (
                <li key={p.id} className={votedThis ? "is-mine" : undefined}>
                  <div className="rule-preview">
                    <Chips {...chipsFor(sprout.program, p.rule, zh ? "zh" : "en")} />
                  </div>
                  <div className="village-foot">
                    <p className="small village-count">
                      {L(
                        `${p.votes} vote${p.votes === 1 ? "" : "s"}, ${p.verified} verified`,
                        zhText`${p.votes} 票，其中 ${p.verified} 张认证`,
                      )}
                      {mine(p.id) && L(" · yours", " · 你提的")}
                      {votedThis && L(" · your vote", " · 你投的")}
                    </p>
                    {view.phase === "vote" && !serverless && !capped && !me?.voted && !tooNew && (
                      <button type="button" className="btn" disabled={busy} onClick={() => void vote(p.id)}>
                        {L("Vote for this", "投这条")}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {view.phase === "vote" && !serverless && tooNew && canVoteAt !== null && (
          <p className="small">
            {L(
              `Your vote counts in ${until(canVoteAt - view.now, false)}: a new voter waits two days, so one person cannot make many voters.`,
              zhText`你的票 ${until(canVoteAt - view.now, true)} 后才算数：新投票人要等两天，免得一个人变出很多投票人。`,
            )}
          </p>
        )}
        {view.phase === "vote" && !serverless && !capped && !me?.voted && !tooNew && record && (
          <label className="village-verify">
            <input type="checkbox" checked={verify} onChange={(e) => setVerify(e.target.checked)} />
            {L(
              `Mark my vote verified: ${pet.name} is kept on X Layer, and its keeper signs too (free, no transaction).`,
              zhText`认证我的票：${pet.name}在 X Layer 上，它的照顾者也签名（免费，不发交易）。`,
            )}
          </label>
        )}
      </section>

      <section aria-label={L(`What ${name} knows`, zhText`${name}会的`)}>
        <h3 className="village-h">
          {L(
            `${name} knows ${view.lessons.length} of ${VILLAGE_LESSONS} lessons`,
            zhText`${name}会 ${view.lessons.length} 条课（最多 ${VILLAGE_LESSONS} 条）`,
          )}
        </h3>
        {view.lessons.length === 0 ? (
          <p className="small">
            {L(
              `${name} still has only the gentle starter brain. The first winner will be its first lesson.`,
              zhText`${name}现在只有温柔系的初始大脑。第一个获胜的提议会是它的第一课。`,
            )}
          </p>
        ) : (
          <ol className="village-list is-lessons">
            {view.lessons.map((r, i) => (
              <li key={i}>
                <div className="rule-preview">
                  <Chips {...chipsFor(sprout.program, r, zh ? "zh" : "en")} />
                </div>
              </li>
            ))}
          </ol>
        )}
        {view.circuitId && (
          <CircuitToy
            pet={sprout.pet}
            brain={sprout.brain}
            target={{ kind: "circuit", circuitId: BigInt(view.circuitId), name: { en: SPROUT.en, zh: SPROUT.zh } }}
            hour={new Date().getHours()}
            reduceMotion={reduce}
            ask={askLive}
            palette={MINT}
          />
        )}
      </section>

      <p className="small village-public">
        {L(
          "Everything on the board is public: each week's tally file lists every proposal and vote with its voter key, and a verified vote names its pet.",
          "公告板上的一切都是公开的：每周的计票文件列出每条提议和每张票及其投票密钥，认证票会写明是哪只宠物。",
        )}
      </p>
      {history && history.length > 0 && (
        <section aria-label={L("Past weeks", "往周")}>
          <h3 className="village-h">{L("Past weeks", "往周")}</h3>
          <ol className="village-list is-history">
            {history.map((w) => (
              <li key={w.week}>
                <p>
                  <b>{w.label}</b>{" "}
                  {w.winner
                    ? L(`${w.votes} votes from ${w.voters} voters.`, zhText`${w.voters} 人投了 ${w.votes} 票。`)
                    : L("No winner; the brain stayed.", "没有获胜者，大脑不变。")}
                </p>
                {w.winner && w.lessons[0] && (
                  <div className="rule-preview">
                    <Chips {...chipsFor(villageProgram(w.lessons), w.lessons[0], zh ? "zh" : "en")} />
                  </div>
                )}
                <WeekProofs w={w} L={L} />
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

/** A week's days in the player's own calendar: "30 Nov to 6 Dec", or "11月30日至12月6日". */
export function weekSpan(from: number, to: number, zh: boolean): string {
  if (zh) {
    const day = (t: number) => zhText`${new Date(t).getMonth() + 1}月${new Date(t).getDate()}日`;
    return zhText`${day(from)}至${day(to)}`;
  }
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
  return `${day.format(from)} to ${day.format(to)}`;
}

/** A closed week's proofs: its circuit, the tape-out and the record on X Layer (where an explorer exists), its tally. */
function WeekProofs({ w, L }: { w: VillageWeek; L: (en: string, zh: string) => string }) {
  const links: { href: string; text: string }[] = [];
  const tape = w.tapeTx ? explorerTx(w.tapeTx) : null;
  if (tape) links.push({ href: tape, text: L("tape-out", "流片交易") });
  const rec = w.recordTx && w.recordTx !== "already" ? explorerTx(w.recordTx) : null;
  if (rec) links.push({ href: rec, text: L("recorded", "上链记录") });
  links.push({ href: `${API_BASE}/api/village/tally/${w.week}`, text: L("tally file", "计票文件") });
  return (
    <p className="small village-proofs">
      {w.circuitId && <span>{L(`circuit #${w.circuitId}`, zhText`#${w.circuitId} 号电路`)} · </span>}
      {links.map((l, i) => (
        <span key={l.href}>
          {i > 0 && " · "}
          <a href={l.href} target="_blank" rel="noreferrer">
            {l.text}
          </a>
        </span>
      ))}
    </p>
  );
}
