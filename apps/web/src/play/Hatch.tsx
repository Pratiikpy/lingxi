/** First run: pick one of three eggs, name it, watch it hatch. */

import { OnChainNote } from "../OnChainNote";
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef } from "react";
import { FOUNDER_SHELL, SHELL, drawEgg, drawPet } from "@lingxi/art";
import { useHoldings } from "../game/holders";
import { markHatched } from "./afterHatch";
import { restoreFocus } from "./handoverFocus";
import { HolderPerkNote } from "./HolderPerk";
import { deployment } from "../game/network";
import { useFounderMarks } from "../game/founderMarks";
import { deferredPanel } from "./Lazy";
import { prefersLessMotion } from "./bringIntoView";

// founder eggs: the sale card and the confirm screen arrive only for a deployment that has the eggs, and
// only when the egg screen is drawn; the first screen's prerender, against a deployment without them, has neither
const foundersHere = () => !!(deployment as { founderEggs?: string } | undefined)?.founderEggs;
const FounderEggCard = deferredPanel(() => import("./founders/FounderEggCard").then((x) => x.FounderEggCard), {
  warm: false,
});
const FounderConfirm = deferredPanel(() => import("./founders/FounderUse").then((x) => x.FounderConfirm), {
  warm: false,
});

/** The gilded shell a TapeCode Test1 holder's eggs wear. */
const GILDED = { O: "#7A4E1A", o: "#B07A2A", D: "#E0A93A", d: "#F5C85A", m: "#FFE39A" };
import type { StarterLine } from "@lingxi/brain";
import { compileProgram, netlistBytes } from "@lingxi/brain";
import { INSTINCTS, type Instinct, composeProgram, instinctBits, nameFromBrain } from "@lingxi/game";
import { useLang, useT, type Key } from "../i18n";
import { play } from "../game/sound";
import { paletteOf } from "../scene/palette";
import { Sprite } from "./Sprite";
import { useSaveFileUi } from "./saveFileUi";
import { useHatchDraft } from "./hatchDraft";
import { NAME_MAX, nameAfterChange, nameAfterComposition, visibleLength } from "./nameInput";
import "./hatch.css";
import { zhText } from "../i18n/spaced";
import { loadRoomScene } from "../scene/sceneLoader";
import { fetchAhead } from "./codeAhead";
import { WalletChoiceHost } from "./WalletChoiceHost";

const LINES: readonly StarterLine[] = ["gentle", "bold", "curious"];

/**
 * The longest the hatched pet waits on its last frame for the room to be ready (Pixi up, the home's pictures on
 * the GPU) after the crack's frames have run. On a slow phone whose first press was Hatch itself, the room's code now
 * runs only after that press, and the room came up without the pet for 437 ms (the transitions suite, slowed
 * look); a room not ready by then draws its own picture until its first frame, as it always could.
 */
export const ROOM_WAIT_MAX_MS = 4000;

export function Hatch({ onHatch }: { onHatch: (line: StarterLine, name: string, instincts: number) => void }) {
  const t = useT();
  const { lang } = useLang();
  // the choices live in a store of their own (hatchDraft.ts), so a first visit's hand-over to the full game keeps them
  const draft = useHatchDraft();
  const { line, draw, typed, cracking, instincts, fromEgg, asking, update } = draft;
  const setLine = (l: StarterLine) => update({ line: l });
  // the suggested name is read from the chosen egg's own circuit; once the player types, it is theirs
  const setCracking = (k: number) => update({ cracking: k });
  // the name comes with the egg, so switching an instinct on never renames the pet under the player's eyes (it
  // did: the button said "Hatch Numibo" and a pet called Sukes hatched); Shuffle or another egg gives a new one
  const eggCircuit = useMemo(() => netlistBytes(compileProgram(composeProgram(line, [], 0))), [line]);
  const suggested = useMemo(() => nameFromBrain(eggCircuit, draw), [eggCircuit, draw]);
  const name = typed ?? suggested[lang === "zh" ? "zh" : "en"];
  const setName = (v: string) => update({ typed: v });
  const toggle = (k: Instinct) => {
    play("tap");
    const on = useHatchDraft.getState().instincts;
    update({ instincts: on.includes(k) ? on.filter((x) => x !== k) : [...on, k] });
  };
  const test1 = useHoldings((h) => h.held?.test1 === true);
  // the fourth choice: an unused founder egg the wallet checked here holds, as X Layer last said (founders.ts)
  const walletEgg = useFounderMarks((s) => (foundersHere() ? s.walletEgg : null));
  // whether the egg is to hatch from a founder egg, and its confirm screen, live in the draft too, so a first visit's
  // hand-over to the full game keeps them (it fell back to an ordinary egg, and an open confirm screen vanished)
  const setFromEgg = (on: boolean) => update({ fromEgg: on });
  const setAsking = (on: boolean) => update({ asking: on });
  const founderEgg = fromEgg && walletEgg ? walletEgg : null;
  // the pet that cracks out wears its line's dawn colours when it hatches from a founder egg
  const founderHatch = founderEgg ?? 0;
  // the egg's shape and crack frames are the same for every line (only the palette differs), so they are drawn once
  const shape = useMemo(
    () => ({ idle: drawEgg("coral", 0), cracks: [0, 1, 2, 3].map((k) => drawEgg("coral", 0, k)) }),
    [],
  );
  const eggs = useMemo(
    () =>
      LINES.map((l) => ({
        l,
        // a TapeCode Test1 holder's eggs come in a gilded shell (cosmetic only)
        pal: test1
          ? { ...SHELL, ...GILDED, x: paletteOf(l).m, X: paletteOf(l).d }
          : { ...SHELL, x: paletteOf(l).m, X: paletteOf(l).d },
        ...shape,
      })),
    [test1, shape],
  );
  const shuffle = () => {
    update({ typed: null, draw: useHatchDraft.getState().draw + 1 });
    play("tap");
  };
  // The room's warm-up, started by the first press (or by Hatch itself), and when it is done
  const room = useRef<{ start: () => void; ready: Promise<void> } | null>(null);
  const hatch = () => {
    // a founder egg is used only after the confirm screen says it cannot be undone
    if (founderEgg && !asking) {
      play("tap");
      setAsking(true);
      return;
    }
    setAsking(false);
    play("hatch");
    // a press that came as neither a pointer nor a key (a screen reader's activation) still starts the room
    room.current?.start();
    const bits = instinctBits(instincts);
    const egg = founderEgg;
    const since = Date.now();
    // whoever receives the pet clears the draft once the pet exists, so the last crack frame stays until then; a pet
    // from a founder egg is then kept on X Layer from it (afterHatch.ts)
    const done = () => {
      markHatched();
      onHatch(line, name, bits);
      if (egg)
        void import("./founders/afterHatch")
          .then((m) => m.keepNewbornAsFounder(egg, name.trim(), line, since))
          // its code could not be fetched: the pet is hatched and unkept, the egg is still the wallet's, and the note says
          // to keep it as a founder from the Pet page
          .catch(() =>
            useFounderMarks.setState({ task: { egg, name: name.trim(), state: "failed", problem: "failed" } }),
          );
    };
    if (prefersLessMotion()) {
      done();
      return;
    }
    let k = 0;
    setCracking(0);
    const ready = room.current?.ready ?? Promise.resolve();
    const id = setInterval(() => {
      k += 1;
      if (k > 4) {
        clearInterval(id);
        // The pet stays on its last frame until the room can draw it at once, for at most ROOM_WAIT_MAX_MS
        let waited: ReturnType<typeof setTimeout> | undefined;
        void Promise.race([ready, new Promise<void>((r) => (waited = setTimeout(r, ROOM_WAIT_MAX_MS)))]).then(() => {
          clearTimeout(waited);
          done();
        });
      } else setCracking(k);
    }, 420);
  };
  const chosen = eggs.find((e) => e.l === line)!;
  // the Hatch button goes with the form; the focus goes to the egg as it cracks, not back to the page
  const stage = useRef<HTMLDivElement>(null);
  const isCracking = cracking >= 0;
  useEffect(() => {
    if (isCracking) stage.current?.focus({ preventScroll: true });
  }, [isCracking]);
  // while the player picks an egg, the room it hatches into is fetched (the scene's code and the home's picture),
  // so the first home screen is drawn at once rather than as an empty box
  useEffect(() => {
    // Pixi is started (warmRoom) at the player's first press or key, never as the screen first draws.
    // Started on arrival it compiled its shaders and drew off screen in the page's first seconds: on CI's Lighthouse run
    // play.html fell from above its floor of 85 to 67 (largest paint 6.6 s, 400 ms blocked). A tap on an egg, a letter
    // of the name or the Hatch button itself all come before the crack, which still gives the room its head start.
    let pressed: () => void = () => {};
    const firstPress = new Promise<void>((r) => (pressed = r));
    const on = ["pointerdown", "keydown"] as const;
    for (const k of on) window.addEventListener(k, pressed, { once: true, passive: true });
    let gone = false;
    // the press is answered first (its frame painted), then the room's work starts; started in the press's own
    // task, when that press was Hatch itself, it held the press's answer 72 to 144 ms (the transitions suite, Event Timing)
    const afterFrame = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    // The code is fetched now but run only after the first press (codeAhead.ts): run as the screen was drawn, Pixi
    // and the world's sheet were two long tasks of play.html's first second on a slow phone
    fetchAhead("room");
    // a warm-up only: if it fails, the room fetches its own code when it is drawn, as it always did
    const ready = firstPress
      .then(afterFrame)
      .then(() => Promise.all([loadRoomScene(), import("@lingxi/world")]))
      .then(async ([scene, { HOME, roomOrHome }]) => {
        const pictures = Object.values(roomOrHome(HOME).bgs);
        // already fetched ahead in a built page; a page without the list fetches them here
        for (const src of pictures) {
          const img = new Image();
          img.src = src;
        }
        // the code ran in its own task; Pixi starts in the next
        await afterFrame();
        // Pixi started and the home's pictures put on the GPU now, so the room draws the new pet at once
        if (!gone) await scene.warmRoom(pictures);
      })
      // a warm-up only: if it fails, the pictures load when the room is drawn
      .catch(() => undefined);
    room.current = { start: () => pressed(), ready };
    return () => {
      room.current = null;
      gone = true;
      for (const k of on) window.removeEventListener(k, pressed);
    };
  }, []);
  // drawn again by the full game after a first visit's handover, the screen puts the keyboard's place back
  const screen = useRef<HTMLElement>(null);
  // in the same task the screen is drawn in (a layout effect), not after the paint: a key pressed in between went
  // to the page, and its click was lost
  const placed = useRef(false);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  // the draft is followed from the moment the screen is drawn: the store's own hook starts to listen only in React's
  // later effects, and until then every letter typed was put back to the name drawn first
  useLayoutEffect(() => useHatchDraft.subscribe(redraw), []);
  useLayoutEffect(() => {
    if (placed.current) return;
    // a choice made after this screen was rendered and before it reached the page is drawn first, in this same task:
    // the name box showed the suggested name until React's later effects, and the next letter typed replaced the
    // player's own name with it
    if (useHatchDraft.getState() !== draft) return redraw();
    placed.current = true;
    restoreFocus(screen.current);
  });
  return (
    <main ref={screen} className="hatch" aria-labelledby="hatch-h">
      <div className="hatch-head">
        <h1 id="hatch-h">{t("hatch.title")}</h1>
        <p>{t("hatch.sub")}</p>
      </div>
      {cracking >= 0 ? (
        <div className="hatch-stage" aria-live="polite" tabIndex={-1} ref={stage}>
          {/* said when the focus arrives here, so the crack is not silence followed by "document" */}
          <span className="sr-only">{t("hatch.cracking", { name })}</span>
          {cracking < 4 ? (
            <div key="egg" className="hatch-shake">
              <Sprite canvas={chosen.cracks[cracking]!} palette={founderEgg ? FOUNDER_SHELL : chosen.pal} scale={5} />
            </div>
          ) : (
            <div key="pet" className="hatch-pop">
              <Sprite
                canvas={drawPet(line, "baby", { expression: "sparkly" })}
                palette={paletteOf(line, founderHatch)}
                scale={5}
                label={name}
              />
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="eggs" role="radiogroup" aria-label={t("hatch.title")}>
            {eggs.map((e) => (
              <button
                key={e.l}
                type="button"
                role="radio"
                aria-checked={line === e.l}
                className="egg"
                onClick={() => (setLine(e.l), play("tap"))}
              >
                <div className="egg-art">
                  <Sprite canvas={e.idle} palette={e.pal} scale={3} />
                </div>
                <b>{t(`line.${e.l}` as Key)}</b>
                <span>{t(`line.${e.l}.desc` as Key)}</span>
              </button>
            ))}
          </div>
          <HolderPerkNote />
          <fieldset className="instincts">
            <legend>{t("hatch.instincts")}</legend>
            <p>{t("hatch.instincts.sub")}</p>
            <div className="instinct-grid">
              {INSTINCTS.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="switch"
                  aria-checked={instincts.includes(k)}
                  className="instinct"
                  onClick={() => toggle(k)}
                >
                  <span className="instinct-knob" aria-hidden="true" />
                  <b>{t(`instinct.${k}` as Key)}</b>
                  <small>{t(`instinct.${k}.desc` as Key)}</small>
                </button>
              ))}
            </div>
          </fieldset>
          <div className="name-row">
            <label htmlFor="pet-name">{t("hatch.name")}</label>
            <p className="name-from" id="pet-name-note">
              {!name.trim()
                ? lang === "zh"
                  ? "先给它起个名字，才能孵化。"
                  : "Give it a name to hatch it."
                : typed === null
                  ? lang === "zh"
                    ? "这颗蛋自己带着的名字，可以改"
                    : "The name this egg came with; change it if you like"
                  : lang === "zh"
                    ? "你起的名字"
                    : "Your own name"}
            </p>
            <div className="name-field">
              <input
                id="pet-name"
                value={name}
                onChange={(e) => setName(nameAfterChange(e))}
                onCompositionEnd={(e) => setName(nameAfterComposition(e))}
                autoComplete="off"
                spellCheck={false}
                aria-describedby="pet-name-note pet-name-count"
              />
              {/* the limit is shown, so a long name is not cut short without a word */}
              <span className="name-count small" id="pet-name-count" aria-live="polite">
                {visibleLength(name)}/{NAME_MAX}
              </span>
              <button type="button" className="shuffle" onClick={shuffle}>
                {t("hatch.shuffle")}
              </button>
            </div>
          </div>
          {/* the next step is always in view: the bar stays at the foot of the screen while the choices above it
              scroll, and comes to rest in its own place after the name; it names the pet it will hatch */}
          <div className="hatch-bar">
            <button type="button" className="hatch-go" onClick={hatch} disabled={!name.trim()}>
              {!name.trim()
                ? t("hatch.go")
                : founderEgg
                  ? lang === "zh"
                    ? zhText`从创始蛋 #${founderEgg} 孵化${name.trim()}`
                    : `Hatch ${name.trim()} from egg #${founderEgg}`
                  : t("hatch.goNamed", { name: name.trim() })}
            </button>
          </div>
          <button type="button" className="hatch-restore" onClick={() => useSaveFileUi.getState().show()}>
            {lang === "zh" ? "有存档文件？从文件恢复" : "Have a save file? Restore it"}
          </button>
          {/* the founder egg's sale card comes after the name and the Hatch button, so the first minute is pick,
              name, hatch, with nothing to buy in between */}
          {foundersHere() && <FounderEggCard where="hatch" onUse={() => setFromEgg(true)} />}
          {/* the fourth choice comes after the sale card, never above it: a purchase that brings it in left the card
              (and its "the egg is yours" note) where the player was looking, instead of pushing it 271 px down */}
          {walletEgg !== null && (
            <button
              type="button"
              role="switch"
              aria-checked={fromEgg}
              className={`egg founder-choice${fromEgg ? " on" : ""}`}
              onClick={() => (play("tap"), setFromEgg(!fromEgg))}
            >
              <span className="founder-choice-egg" aria-hidden="true">
                <Sprite canvas={shape.idle} palette={FOUNDER_SHELL} scale={2} />
              </span>
              <b>{lang === "zh" ? zhText`从创始蛋 #${walletEgg} 孵化` : `Hatch from founder egg #${walletEgg}`}</b>
              <span>
                {lang === "zh"
                  ? "它会穿着本系的晨曦配色出生，并存上 X Layer。"
                  : "It is born in its line's dawn colours and kept on X Layer."}
              </span>
            </button>
          )}
        </>
      )}
      {cracking < 0 && <OnChainNote lang={lang as "en" | "zh"} />}
      {asking && founderEgg && (
        <FounderConfirm
          who={{ name: name.trim(), line, stage: "baby" }}
          egg={founderEgg}
          how="hatch"
          busy={false}
          onYes={hatch}
          onNo={() => setAsking(false)}
        />
      )}
      <WalletChoiceHost />
    </main>
  );
}
