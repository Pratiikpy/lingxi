/**
 * How well the pet knows the room it is in (plan 4.5; row B5). A labelled chip beside "Look around": the bar and its
 * count in words, so a phone player reads it without hovering, and one tap says what it is for.
 */

import { useEffect } from "react";
import { create } from "zustand";
import { useLang } from "../i18n";
import { play } from "../game/sound";
import { zhText } from "../i18n/spaced";

/** How long the explanation stays up after a tap. */
const WHY_MS = 6000;

/**
 * P4 (the play-test, 2026-11-30): the explanation is a notice in the room's lane (NoticeLane), first of them, as the
 * thing the player asked for. Hung from the chip it lay under the pet's words and the rules mark, which the lane draws
 * over the room, and only a blank strip of it showed. Here it is said where every passing word is said, and goes as
 * they do: after its time, on Escape, on a second tap, when the circuit opens (PlayApp) or when the room goes.
 */
export const useFamiliarWhy = create<{
  open: null | { full: boolean };
  show: (full: boolean) => void;
  hide: () => void;
}>((set) => ({
  open: null,
  show: (full) => set({ open: { full } }),
  hide: () => set({ open: null }),
}));

const WHY_ID = "familiar-why";

export function Familiar({ known, size }: { known: number; size: number }) {
  const { lang } = useLang();
  const zh = lang === "zh";
  const open = useFamiliarWhy((s) => s.open);
  const { show, hide } = useFamiliarWhy.getState();
  const n = Math.min(known, size);
  const full = n >= size;
  // the room going (a move, a visit) takes its explanation with it
  useEffect(() => () => useFamiliarWhy.getState().hide(), []);
  return (
    <span className="familiar-wrap">
      <button
        type="button"
        className={`familiar${full ? " is-full" : ""}`}
        aria-expanded={!!open}
        aria-controls={open ? WHY_ID : undefined}
        aria-label={zh ? zhText`对这里的熟悉程度：${n}/${size}` : `How well your pet knows this place: ${n} of ${size}`}
        onClick={() => (play("tap"), open ? hide() : show(full))}
      >
        <span
          className="familiar-bar"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={size}
          aria-valuenow={n}
          aria-hidden="true"
        >
          <i style={{ width: `${Math.round((100 * n) / size)}%` }} />
        </span>
        {/* R21: beside the room's name on a narrow room the count speaks for itself; the word shows where there is room */}
        <span>
          <span className="familiar-word">{zh ? "熟悉 " : "Known "}</span>
          {n}/{size}
        </span>
      </button>
    </span>
  );
}

/** The explanation, in the notice lane: up for its time, gone on Escape. */
export function FamiliarWhy() {
  const { lang } = useLang();
  const zh = lang === "zh";
  const open = useFamiliarWhy((s) => s.open);
  useEffect(() => {
    if (!open) return;
    const { hide } = useFamiliarWhy.getState();
    const t = setTimeout(hide, WHY_MS);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && hide();
    window.addEventListener("keydown", onKey);
    return () => (clearTimeout(t), window.removeEventListener("keydown", onKey));
  }, [open]);
  if (!open) return null;
  return (
    <p id={WHY_ID} className="familiar-why" role="status">
      {open.full
        ? zh
          ? "它很熟悉这里了：再找找，会发现藏着的东西。"
          : "It knows this place well now: look around to find what is hidden here."
        : zh
          ? "常来这里找找。熟悉了，就会发现藏着的东西。"
          : "Look around here often. Once your pet knows a place, it finds what is hidden there."}
    </p>
  );
}
