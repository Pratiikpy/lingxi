/**
 * Row T, the circuit toy (BUILD-STATUS 398), shared by the landing and the game's Mind tab. A person flips the pet's
 * senses; the pet's own brain answers at once in the page (the face, the deciding rule, the gates that carried a 1),
 * and the same situation is asked of X Layer, whose answer is marked beside it. Nothing is saved or changes the pet.
 */
import { useEffect, useMemo, useState } from "react";
import { useOnline } from "./useOnline";
import { type Palette, boundingBox, drawPet } from "@lingxi/art";
import { encodeSenses, runBeat, stateBits } from "@lingxi/brain";
import type { Brain, Pet } from "@lingxi/game";
import { useLang } from "../i18n";
import { paletteOf } from "../scene/palette";
import { useOwnFounder } from "../game/founderMarks";
import { BrainView } from "./BrainView";
import { Icon, type IconName } from "./icons";
import { Chips } from "./parts";
import { MOOD_NAMES, WANT_NAMES, decidingChips } from "./ruleText";
import { Sprite } from "./Sprite";
import { type Beat, SLOW_MS, SWITCHES, type SwitchId, chainMark, faceFor, toggled, toySenses } from "./toy";
import type { ToyTarget } from "../game/toyChain";
import type { LiveAnswer } from "../game/toyLive";
import "./toy.css";
import { zhText } from "../i18n/spaced";

/** Each switch's picture, from the game's own icons. */
const ICON: Record<SwitchId, IconName> = {
  hungry: "bowl",
  tired: "moon",
  dirty: "sparkle",
  friend: "paw",
  scary: "look",
  here: "hand",
};

/** How long after the last flip X Layer is asked (a quick run of flips asks once). */
const ASK_AFTER_MS = 400;

type Ask =
  | { phase: "idle" }
  | { phase: "asking"; word: number; slow: boolean }
  | { phase: "answered"; a: LiveAnswer; word: number }
  | { phase: "down"; word: number };

export interface CircuitToyProps {
  pet: Pet;
  brain: Brain;
  target: ToyTarget;
  /** the local hour the time of day follows */
  hour: number;
  reduceMotion: boolean;
  /** asks X Layer (the game's and the landing's live client; tests pass their own) */
  ask: (target: ToyTarget, s: { stateBits: readonly number[]; word: number }) => Promise<LiveAnswer>;
  /** colours other than its line's (Sprout, the village pet, is mint) */
  palette?: Palette;
}

export function CircuitToy({ pet, brain, target, hour, reduceMotion, ask, palette }: CircuitToyProps) {
  const founder = useOwnFounder(pet);
  const zh = useLang((s) => s.lang) === "zh";
  const lang = zh ? "zh" : "en";
  const L = (en: string, cn: string) => (zh ? cn : en);
  const [on, setOn] = useState<ReadonlySet<SwitchId>>(() => new Set(["here"]));
  const word = encodeSenses(toySenses(on, hour));

  // the page's own answer, from the pet's real brain, its memory as it is now
  const local = useMemo(() => {
    const st = Uint8Array.from(pet.brain);
    const out = brain.fast.step(st, word);
    const rule = brain.program ? runBeat(brain.program, pet.brain.slice(0, stateBits(brain.program)), word).rule : -1;
    const state = Array.from(st).reduce((v, b, i) => v + (b ? 2 ** i : 0), 0);
    return { out, state, rule, want: out & 7, mood: (out >> 3) & 3, nudge: (out >> 5) & 7 };
  }, [pet.brain, brain, word]);

  // the pet as BrainView draws it: this situation stored as its last beat, so the gates of this answer light up
  const shown: Pet = useMemo(
    () => ({
      ...pet,
      last: { want: local.want, mood: local.mood, nudge: local.nudge, rule: local.rule, word, before: pet.brain },
    }),
    [pet, local, word],
  );

  const onChain = target.kind === "starter" || target.kind === "pet" || target.kind === "circuit";
  const online = useOnline();
  const [asked, setAsked] = useState<Ask>({ phase: "idle" });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!onChain || !online) return;
    // a question superseded by a newer flip is let go: only the newest answer is shown
    let current = true;
    let slowTimer: ReturnType<typeof setTimeout> | undefined;
    const t = setTimeout(() => {
      setAsked({ phase: "asking", word, slow: false });
      slowTimer = setTimeout(() => current && setAsked({ phase: "asking", word, slow: true }), SLOW_MS);
      ask(target, { stateBits: pet.brain, word }).then(
        (a) => current && setAsked({ phase: "answered", a, word }),
        () => current && setAsked({ phase: "down", word }),
      );
    }, ASK_AFTER_MS);
    return () => {
      current = false;
      clearTimeout(t);
      clearTimeout(slowTimer);
    };
  }, [onChain, online, target, pet.brain, word, ask, retry]);
  // what the mark shows: only an answer to this very situation; anything older means a new one is on its way
  const view: Ask | { phase: "offline" } = useMemo(
    () => (!online ? { phase: "offline" } : asked.phase !== "idle" && asked.word === word ? asked : { phase: "idle" }),
    [online, asked, word],
  );

  // a disagreement should never happen: raised as an error, which the error reporter sends to the server (P8)
  useEffect(() => {
    if (view.phase !== "answered") return;
    const a = view.a;
    if (a.out === local.out && a.state === local.state) return;
    globalThis.reportError?.(
      new Error(
        `circuit toy: X Layer answered ${a.out}/${a.state}, the page ${local.out}/${local.state} (${target.kind}, word ${word}, block ${a.block})`,
      ),
    );
  }, [view, word, local, target.kind]);

  const face = faceFor(local.want, local.mood);
  // drawn as a baby and cropped to the pet itself, so no empty canvas stands above it
  const art = useMemo(() => {
    const canvas = drawPet(pet.line, "baby", { expression: face, ...(pet.form ? { form: pet.form } : {}) });
    const b = boundingBox(canvas);
    return { canvas, crop: { x: Math.max(0, b.x - 1), y: Math.max(0, b.y - 1), w: b.w + 2, h: b.h + 2 } };
  }, [pet.line, pet.form, face]);
  const chips = brain.program ? decidingChips(brain.program, local.rule, lang) : null;
  const doing = `${WANT_NAMES[lang][local.want]} · ${MOOD_NAMES[lang][local.mood]}`;

  return (
    <section className="toy" aria-label={L("Try its brain", "试试它的大脑")}>
      <div className="toy-switches" role="group" aria-label={L("What it senses", "它感觉到的")}>
        {SWITCHES.map((sw) => {
          const pressed = on.has(sw.id);
          return (
            <button
              key={sw.id}
              type="button"
              className={`toy-switch${pressed ? " is-on" : ""}`}
              aria-pressed={pressed}
              onClick={() => setOn((s) => toggled(s, sw.id))}
            >
              <Icon name={ICON[sw.id]} size={28} />
              <span>{zh ? sw.zh : sw.en}</span>
            </button>
          );
        })}
      </div>

      <div className="toy-answer">
        <Sprite
          canvas={art.canvas}
          crop={art.crop}
          palette={palette ?? paletteOf(pet.line, founder)}
          scale={4}
          label={pet.name}
        />
        <div className="toy-says">
          <p className="toy-doing" aria-live="polite">
            {L(`${pet.name} would ${doing}`, zhText`${pet.name}会：${doing}`)}
          </p>
          {chips ? (
            <div className="toy-rule">
              <Chips when={chips.when} then={chips.then} want={chips.want} />
            </div>
          ) : null}
          <ChainLine
            asked={view}
            local={local}
            target={target}
            L={L}
            onRetry={() => (setAsked({ phase: "asking", word, slow: false }), setRetry((n) => n + 1))}
          />
        </div>
      </div>

      <BrainView pet={shown} reduceMotion={reduceMotion} />
    </section>
  );
}

/** A block number grouped in threes whatever the device's locale (an Indian locale groups 7,70,00,001). */
const blockText = (n: bigint) => n.toLocaleString("en-US");

type ChainProps = {
  asked: Ask | { phase: "offline" };
  local: Beat;
  target: ToyTarget;
  L: (en: string, zh: string) => string;
  onRetry: () => void;
};

/** Whose brain X Layer is asked about, as the line names it. */
function whoOf(target: ToyTarget, L: ChainProps["L"]): string {
  if (target.kind === "pet") return L(`pet #${target.petId}'s brain`, zhText`#${target.petId} 号宠物的大脑`);
  if (target.kind === "circuit")
    return L(
      `${target.name.en} (circuit #${target.circuitId})`,
      zhText`${target.name.zh}（#${target.circuitId} 号电路）`,
    );
  return L("its egg's brain", "它的蛋的大脑");
}

/** A block number longer than X Layer's will be for years, to size the line before the answer comes. */
const LONG_BLOCK = 999_999_999n;

/**
 * T16-2: the line under the pet changes while the sheet is open (asking, then X Layer's answer), and the answer is
 * longer: it grew by a line and pushed the brain below it down 21 px with nothing pressed. Its slot holds, unseen, the
 * longest lines it can become, so it is as tall from its first frame as it will ever be, at any width and in either
 * language. A line that never changes (no brain on X Layer, or offline) needs no slot.
 */
function ChainLine(props: ChainProps) {
  const { asked, target, L } = props;
  if (target.kind === "browser-only" || target.kind === "stale" || asked.phase === "offline")
    return <ChainText {...props} />;
  const who = whoOf(target, L);
  const block = blockText(LONG_BLOCK);
  const longest = [
    L(
      `X Layer answered differently for ${who} at block ${block}. This has been reported.`,
      zhText`在区块 ${block}，X Layer 对${who}的回答不一样，已经报告。`,
    ),
    L(
      `✓ X Layer agrees: ${who}, block ${block} (through Lingxi's server; the public nodes were busy).`,
      zhText`✓ X Layer 的回答一样：${who}，区块 ${block}（公共节点忙，经由灵犀服务器）。`,
    ),
    L(
      "X Layer did not answer; the answer shown is your browser's. Ask again",
      "X Layer 没有回答；上面是你浏览器算出的答案。 再问一次",
    ),
  ];
  return (
    <div className="toy-chain-slot">
      <ChainText {...props} />
      {longest.map((text) => (
        <p key={text} className="toy-chain-sizer" aria-hidden="true">
          {text}
        </p>
      ))}
    </div>
  );
}

function ChainText({ asked, local, target, L, onRetry }: ChainProps) {
  if (target.kind === "browser-only")
    return (
      <p className="toy-chain is-note">
        {L(
          "This brain lives in your browser for now. Keep your pet on X Layer and X Layer will answer for it too.",
          "这个大脑现在只在你的浏览器里。把宠物留在 X Layer 上，X Layer 也会替它回答。",
        )}
      </p>
    );
  if (target.kind === "stale")
    return (
      <p className="toy-chain is-note">
        {L(
          `It has learned since its brain was last saved on X Layer (pet #${target.petId}), so X Layer would answer for the older brain. Save it to compare again.`,
          zhText`它在上次把大脑存上 X Layer（#${target.petId} 号宠物）之后又学了新东西，链上回答的会是旧大脑。保存一下再对照。`,
        )}
      </p>
    );
  const who = whoOf(target, L);
  if (asked.phase === "offline")
    return (
      <p className="toy-chain is-note">
        {L("You are offline, so X Layer is not asked.", "你现在离线，所以没有问 X Layer。")}
      </p>
    );
  if (asked.phase === "idle") return <p className="toy-chain">{L("Asking X Layer…", "正在问 X Layer…")}</p>;
  if (asked.phase === "down")
    return (
      <p className="toy-chain is-warn">
        {L(
          "X Layer did not answer; the answer shown is your browser's.",
          "X Layer 没有回答；上面是你浏览器算出的答案。",
        )}{" "}
        <button type="button" className="link" onClick={onRetry}>
          {L("Ask again", "再问一次")}
        </button>
      </p>
    );
  if (asked.phase === "asking") {
    const slow = asked.slow;
    return (
      <p className="toy-chain">
        {slow
          ? L("X Layer is slow; still asking…", "X Layer 有点慢，还在问…")
          : L(`Asking X Layer about ${who}…`, zhText`正在问 X Layer：${who}…`)}
      </p>
    );
  }
  const a = asked.a;
  const kind = chainMark({
    phase: "answered",
    local,
    chain: { out: a.out, state: a.state },
    block: a.block,
    viaServer: a.viaServer,
  }).kind;
  if (kind === "differs")
    return (
      <p className="toy-chain is-warn" aria-live="polite">
        {L(
          `X Layer answered differently for ${who} at block ${blockText(a.block)}. This has been reported.`,
          zhText`在区块 ${blockText(a.block)}，X Layer 对${who}的回答不一样，已经报告。`,
        )}
      </p>
    );
  return (
    <p className="toy-chain is-ok" aria-live="polite">
      {L(
        `X Layer agrees: ${who}, block ${blockText(a.block)}${kind === "agrees-via-server" ? " (through Lingxi's server; the public nodes were busy)" : ""}.`,
        zhText`X Layer 的回答一样：${who}，区块 ${blockText(a.block)}${kind === "agrees-via-server" ? "（公共节点忙，经由灵犀服务器）" : ""}。`,
      )}
    </p>
  );
}
