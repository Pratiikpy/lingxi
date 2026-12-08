/**
 * Using a founder egg (plan 47 A3), on the Pet page's X Layer panel: keep a pet raised on this device as a founder
 * (hatched on X Layer from the egg, with the same starter brain and state an ordinary keep uses), give a pet already
 * kept the founder's mark (crown), or, for a founder, its number and a link to its proof. Each use first shows the
 * confirm screen: the pet in its dawn colours, its name and the number, and that using an egg cannot be undone. A pet
 * this device's own key keeps is told to move to the wallet first. Nothing here changes how a pet thinks or plays.
 */
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { drawPet } from "@lingxi/art";
import { type Pet, stageOf } from "@lingxi/game";
import { useLang } from "../../i18n";
import { play } from "../../game/sound";
import { now } from "../../game/gameClock";
import { useChain, type ChainRecord } from "../../game/chain";
import {
  type FounderProblem,
  checkWallet,
  crown,
  eggToUse,
  followCrown,
  founderProblem,
  knownWallets,
  readEggs,
  readSale,
  useFounders,
} from "../../game/founders";
import { paletteOf } from "../../scene/palette";
import { Sprite } from "../Sprite";
import { FounderEggArt } from "./FounderEggCard";
import { problemText } from "./founderWords";
import "../family.css";
import "./founders.css";
import { zhText } from "../../i18n/spaced";

type Lang = "en" | "zh";
const SUPPLY_FALLBACK = 419;

/** Who an egg is used for: a pet that exists, or the one the egg screen is about to hatch. */
export interface FounderWho {
  name: string;
  line: Pet["line"];
  stage: "baby" | "child" | "teen" | "adult";
  form?: Pet["form"];
}

export const whoOf = (pet: Pet): FounderWho => {
  const st = stageOf(pet, now());
  return {
    name: pet.name,
    line: pet.line,
    stage: st === "elder" ? "adult" : st,
    ...(pet.form ? { form: pet.form } : {}),
  };
};

/** The pet as it will look once its egg is used: its own stage and form, in its line's dawn colours. */
function DawnPet({ who, scale = 3 }: { who: FounderWho; scale?: number }) {
  const canvas = useMemo(
    () => drawPet(who.line, who.stage, { expression: "sparkly", ...(who.form ? { form: who.form } : {}) }),
    [who.line, who.stage, who.form],
  );
  return <Sprite canvas={canvas} palette={paletteOf(who.line, 1)} scale={scale} label={who.name} />;
}

/**
 * The confirm screen before an egg is used: who becomes which founder, how it will look, and that it cannot be undone.
 * Named by its heading and its sentence (R93), modal (R73).
 */
export function FounderConfirm({
  who: pet,
  egg,
  how,
  busy,
  onYes,
  onNo,
}: {
  who: FounderWho;
  egg: number;
  /** a new pet from the egg, a pet raised here kept as a founder, or a kept pet crowned */
  how: "hatch" | "keep" | "crown";
  busy: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  const lang = useLang((s) => s.lang) as Lang;
  const L = (en: string, zh: string) => (lang === "zh" ? zh : en);
  const supply = useFounders((s) => s.sale?.supply ?? SUPPLY_FALLBACK);
  const id = `founder-confirm-${how}`;
  // over the whole page, never inside the sheet it was opened from (a sheet's own transform would hold it)
  return createPortal(
    <div className="fam-modal" role="dialog" aria-modal="true" aria-labelledby={`${id}-h ${id}-p`}>
      <div className="fam-card founder-confirm">
        <h3 id={`${id}-h`}>{L(`Use founder egg #${egg}?`, zhText`用掉创始蛋 #${egg}？`)}</h3>
        <div className="founder-preview" aria-hidden="true">
          <FounderEggArt scale={2} />
          <DawnPet who={pet} />
        </div>
        <p id={`${id}-p`}>
          {how === "crown"
            ? L(
                `${pet.name} becomes founder #${egg} / ${supply} on X Layer and wears its dawn colours for life, wherever it is drawn and whoever keeps it.`,
                zhText`${pet.name}会成为 X Layer 上的创始 #${egg} / ${supply}，一辈子穿着晨曦配色，无论在哪里出现、由谁照顾。`,
              )
            : how === "hatch"
              ? L(
                  `${pet.name} hatches from egg #${egg} and is kept on X Layer as founder #${egg} / ${supply}, wearing its line's dawn colours for life. Your wallet opens once the egg has cracked.`,
                  zhText`${pet.name}会从蛋 #${egg} 孵出来，存上 X Layer，成为创始 #${egg} / ${supply}，一辈子穿着本系的晨曦配色。蛋破壳后钱包会打开。`,
                )
              : L(
                  `${pet.name} is kept on X Layer from egg #${egg}, as founder #${egg} / ${supply}, and wears its dawn colours for life. Its mind, meters and days are the same as an ordinary keep's.`,
                  zhText`${pet.name}会从蛋 #${egg} 存上 X Layer，成为创始 #${egg} / ${supply}，一辈子穿着晨曦配色。它的大脑、数值和天数和普通保存完全一样。`,
                )}
        </p>
        <p className="founder-final">
          {L(
            "Using an egg cannot be undone: the egg is burned, and the number stays with this pet.",
            "用掉的蛋不能退回：蛋会被销毁，编号永远跟着这只宠物。",
          )}
        </p>
        <p className="small">
          {L(
            "It changes how it looks and nothing else: not how it thinks, fights, grows, earns or what it finds. Your wallet asks for a network fee only.",
            "它只改变样子，别的都不变：不影响思考、切磋、成长、赚钱和找到的东西。钱包只会收一点网络费。",
          )}
        </p>
        <div className="row">
          <button type="button" className="btn" disabled={busy} onClick={() => (play("tap"), onNo())}>
            {L("Not now", "先不用")}
          </button>
          <button type="button" className="btn primary" disabled={busy} onClick={() => (play("tap"), onYes())}>
            {busy
              ? L("Waiting for the wallet…", "等待钱包……")
              : how === "crown"
                ? L(`Give ${pet.name} the mark`, zhText`给${pet.name}戴上`)
                : L(`Use egg #${egg}`, zhText`用蛋 #${egg}`)}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The eggs the wallets this device knows hold, read once the panel opens (nothing is signed). */
function useKnownEggs() {
  const eggs = useFounders((s) => s.eggs);
  const wallet = useFounders((s) => s.wallet);
  useEffect(() => {
    void readSale();
    for (const w of knownWallets()) void readEggs(w);
  }, []);
  return eggToUse(eggs, wallet ?? undefined);
}

/** For a pet raised on this device and not yet kept: "Keep as a founder" when a known wallet holds an unused egg. */
export function FounderKeep({ pet }: { pet: Pet }) {
  const lang = useLang((s) => s.lang) as Lang;
  const L = (en: string, zh: string) => (lang === "zh" ? zh : en);
  const use = useKnownEggs();
  const busy = useChain((s) => s.busy);
  const error = useChain((s) => s.error);
  const [asking, setAsking] = useState(false);
  const [checking, setChecking] = useState<"idle" | "busy" | FounderProblem | "none">("idle");
  if (pet.family) return null;
  // no wallet this device knows holds an egg: one read-only check, nothing to sign
  if (!use) {
    const check = async () => {
      play("tap");
      setChecking("busy");
      try {
        const got = await checkWallet();
        setChecking(got.eggs.length ? "idle" : "none");
      } catch (e) {
        setChecking(founderProblem(e));
      }
    };
    return (
      <p className="small founder-check">
        <button type="button" className="link" disabled={checking === "busy"} onClick={() => void check()}>
          {checking === "busy"
            ? L("Checking…", "查看中……")
            : knownWallets().length
              ? L("Hold a founder egg in another wallet? Check it", "别的钱包里有创始蛋？查看一下")
              : L("Hold a founder egg? Check my wallet", "有创始蛋？查看我的钱包")}
        </button>
        {checking === "none" && (
          <span role="status"> {L("This wallet holds no unused founder egg.", "这个钱包里没有未用的创始蛋。")}</span>
        )}
        {checking !== "idle" && checking !== "busy" && checking !== "none" && (
          <span role="alert"> {problemText(checking, lang)}</span>
        )}
      </p>
    );
  }
  const go = async () => {
    await useChain.getState().keep(pet, BigInt(use.egg));
    setAsking(false);
    void readEggs(use.wallet);
    void readSale();
  };
  const refused = error?.startsWith("founder.") ? (error.slice(8) as FounderProblem) : null;
  return (
    <div className="founder-row">
      <b>{L(`Founder egg #${use.egg}`, zhText`创始蛋 #${use.egg}`)}</b>
      <p className="small">
        {L(
          `Keep ${pet.name} on X Layer from this egg instead, and it becomes a founder: its line's dawn colours for life.`,
          zhText`也可以用这颗蛋把${pet.name}存上 X Layer，它就成了创始宠物：一辈子穿着本系的晨曦配色。`,
        )}
      </p>
      <button
        type="button"
        className="btn primary"
        disabled={busy !== "idle"}
        onClick={() => (play("tap"), setAsking(true))}
      >
        {L("Keep as a founder", "作为创始宠物保存")}
      </button>
      {refused && (
        <p className="small" role="alert">
          {problemText(refused, lang)}
        </p>
      )}
      {asking && (
        <FounderConfirm
          who={whoOf(pet)}
          egg={use.egg}
          how="keep"
          busy={busy !== "idle"}
          onYes={() => void go()}
          onNo={() => setAsking(false)}
        />
      )}
    </div>
  );
}

/**
 * For a pet kept on X Layer: a founder's number with a link to its proof; otherwise, when a known wallet holds an egg,
 * "give it the founder's mark", or why a pet this device's key keeps must move to the wallet first.
 */
export function FounderMark({ pet, record }: { pet: Pet; record: ChainRecord }) {
  const lang = useLang((s) => s.lang) as Lang;
  const L = (en: string, zh: string) => (lang === "zh" ? zh : en);
  const supply = useFounders((s) => s.sale?.supply ?? SUPPLY_FALLBACK);
  const use = useKnownEggs();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  if (record.founder)
    return (
      <div className="founder-row">
        <b>{L(`Founder #${record.founder} / ${supply}`, zhText`创始 #${record.founder} / ${supply}`)}</b>
        <a href={`verify.html#${record.petId}`}>{L("See its proof", "查看它的证明")}</a>
        <a href="founders.html">{L("The founders' wall", "创始者名录")}</a>
      </div>
    );
  if (!use) return null;
  if (record.device)
    return (
      <div className="founder-row">
        <b>{L(`Founder egg #${use.egg}`, zhText`创始蛋 #${use.egg}`)}</b>
        <p className="small">{problemText("deviceKept", lang)}</p>
      </div>
    );
  const go = async () => {
    setBusy(true);
    setNote(null);
    try {
      await crown(pet, use.egg, (s) =>
        setStep(
          s === "wallet"
            ? L("Opening your wallet on X Layer…", "正在 X Layer 上打开钱包……")
            : L("Confirm in your wallet (network fee only).", "请在钱包里确认（只需网络费）。"),
        ),
      );
      play("success");
      setNote({
        ok: true,
        text: L(`${pet.name} is founder #${use.egg} now.`, zhText`${pet.name}现在是创始 #${use.egg} 了。`),
      });
    } catch (e) {
      const problem = founderProblem(e);
      if (problem === "stillPending" && e instanceof Error && "tx" in e && typeof e.tx === "string") {
        // HB8-18: sent and not confirmed yet. Said so, and the mark stays under way (no second press) while it is
        // followed; once X Layer confirms it the row says the pet's number
        setAsking(false);
        setStep("");
        setNote({
          ok: true,
          text: L(
            "It was sent to X Layer and isn't confirmed yet. Don't send it again: the mark shows here once X Layer confirms it.",
            "已经发到 X Layer，还没有确认。请不要再发一次：X Layer 确认后印记会显示在这里。",
          ),
        });
        const n = await followCrown(pet, e.tx);
        if (n !== null) {
          play("success");
          setNote({ ok: true, text: L(`${pet.name} is founder #${n} now.`, zhText`${pet.name}现在是创始 #${n} 了。`) });
        }
      } else {
        play("error");
        setNote({ ok: false, text: problemText(problem, lang) });
      }
    }
    setAsking(false);
    setBusy(false);
    setStep("");
  };
  return (
    <div className="founder-row">
      <b>{L(`Founder egg #${use.egg}`, zhText`创始蛋 #${use.egg}`)}</b>
      <button type="button" className="btn primary" disabled={busy} onClick={() => (play("tap"), setAsking(true))}>
        {L(`Give ${pet.name} the founder's mark`, zhText`给${pet.name}戴上创始印记`)}
      </button>
      {step && (
        <p className="small" role="status">
          {step}
        </p>
      )}
      {note && (
        <p className="small" role={note.ok ? "status" : "alert"}>
          {note.text}
        </p>
      )}
      {asking && (
        <FounderConfirm
          who={whoOf(pet)}
          egg={use.egg}
          how="crown"
          busy={busy}
          onYes={() => void go()}
          onNo={() => setAsking(false)}
        />
      )}
    </div>
  );
}
