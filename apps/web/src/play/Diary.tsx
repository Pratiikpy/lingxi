/**
 * The pet's diary (PRD S1): today's page, written from a replay of its real
 * logged thoughts, and a card image to share on X, WeChat or Telegram.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { drawPet, toRgba } from "@lingxi/art";
import type { Rule } from "@lingxi/brain";
import { type Pet, diaryOf, diaryText, mindBrain, stageOf, ruleGrowth, villageProgram, weekClose } from "@lingxi/game";
import { useLang } from "../i18n";
import { play } from "../game/sound";
import { useWorld } from "../game/world";
import { noteEvent } from "../game/tally";
import { roomOrHome, HOME_ROOM } from "@lingxi/world";
import { paletteOf, type PetStage } from "../scene/palette";
import { useFounderMarks } from "../game/founderMarks";
import { now } from "../game/gameClock";
import { recordOf } from "../game/chain";
import { diaryFooter } from "./diaryFooter";
import { localDayOf, readVillageDays } from "../game/villageDays";
import { API_BASE } from "../game/apiBase";
import { chipsFor } from "./ruleText";
import { ruleSpoken } from "./rowAct";
import { zhText } from "../i18n/spaced";

type Lang = "en" | "zh";
const drawn = (s: string): PetStage => (s === "elder" ? "adult" : (s as PetStage));

export function DiaryPanel({ pet }: { pet: Pet }) {
  const lang = useLang((s) => s.lang) as Lang;
  const [busy, setBusy] = useState(false);
  const room = useWorld((s) => s.world.room);
  const backdrop = roomOrHome(room).bgs.day;
  // the log grows by a word every beat, so the pet changing and the log changing come at the same pace
  const lines = useMemo(
    () =>
      diaryOf(pet, (lessons, outside, skills) =>
        mindBrain({
          line: pet.line,
          lessons,
          family: pet.family,
          instincts: pet.instincts,
          outside,
          growth: ruleGrowth(skills),
        }),
      ),
    [pet],
  );
  const date = new Date(now()).toLocaleDateString(lang === "zh" ? "zh-CN" : "en-GB", {
    month: "long",
    day: "numeric",
    weekday: "long",
  });

  const share = async () => {
    setBusy(true);
    try {
      const blob = await card(
        pet,
        lines.map((l) => diaryText(l, lang)),
        date,
        lang,
        backdrop.endsWith(".gif") ? HOME_ROOM.bgs.day : backdrop,
      );
      const file = new File([blob], `${pet.name}-diary.png`, { type: "image/png" });
      const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
      if (nav.share && nav.canShare?.({ files: [file] }))
        await nav.share({ files: [file], title: lang === "zh" ? zhText`${pet.name}的日记` : `${pet.name}'s diary` });
      else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
      play("success");
    } catch {
      // the share sheet was dismissed
    } finally {
      setBusy(false);
    }
  };

  // the diary counts as read once half of it has been on screen (quests count it)
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        noteEvent("diary-read");
        io.disconnect();
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={box} className="chainpanel diary">
      <p className="label">{lang === "zh" ? zhText`${pet.name}的日记 · ${date}` : `${pet.name}'s diary · ${date}`}</p>
      <ul className="diary-lines">
        {lines.map((l, i) => (
          <li key={i}>{diaryText(l, lang)}</li>
        ))}
      </ul>
      <p className="small">
        {lang === "zh"
          ? "每一句都来自它今天真实的念头，重放它的电路得出。"
          : "Every line comes from its real thoughts today, replayed through its circuit."}
      </p>
      <GreenLines lang={lang} name={pet.name} />
      <button type="button" className="btn" disabled={busy} onClick={share}>
        {lang === "zh" ? "分享今天这页" : "Share today's page"}
      </button>
    </div>
  );
}

/** A 1080×1350 card: the pet, the date, the day's lines. */
async function card(pet: Pet, lines: string[], date: string, lang: Lang, backdrop: string): Promise<Blob> {
  const W = 1080;
  const H = 1350;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#FFF7E8";
  g.fillRect(0, 0, W, H);
  // the pet in the room it is in today, cropped to the frame
  const bg = await new Promise<HTMLImageElement>((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error("no backdrop"));
    im.src = backdrop;
  });
  g.save();
  g.beginPath();
  g.roundRect(60, 60, W - 120, 560, 48);
  g.clip();
  g.imageSmoothingEnabled = false;
  const side = W - 120;
  g.drawImage(bg, 0, bg.height * 0.18, bg.width, bg.height * (560 / side), 60, 60, side, 560);
  g.restore();
  g.beginPath();
  g.roundRect(60, 60, W - 120, 560, 48);
  g.strokeStyle = "#2B2140";
  g.lineWidth = 8;
  g.stroke();
  // the pet, pixel-crisp
  const art = drawPet(pet.line, drawn(stageOf(pet, now())), {
    expression: "happy",
    ...(pet.form ? { form: pet.form } : {}),
  });
  const img = new ImageData(
    new Uint8ClampedArray(toRgba(art, paletteOf(pet.line, useFounderMarks.getState().byPet[String(pet.bornAt)]), 1)),
    art.w,
    art.h,
  );
  const tmp = document.createElement("canvas");
  tmp.width = art.w;
  tmp.height = art.h;
  tmp.getContext("2d")!.putImageData(img, 0, 0);
  g.imageSmoothingEnabled = false;
  const scale = 10;
  g.drawImage(tmp, W / 2 - (art.w * scale) / 2, 610 - art.h * scale, art.w * scale, art.h * scale);
  await document.fonts.ready;
  g.fillStyle = "#2B2140";
  g.font = `700 64px "Pixelify Sans Variable", "Baloo 2 Variable", sans-serif`;
  g.textAlign = "left";
  g.fillText(lang === "zh" ? zhText`${pet.name}的日记` : `${pet.name}'s diary`, 80, 720);
  g.font = `600 34px "Baloo 2 Variable", "Noto Sans SC", sans-serif`;
  g.fillStyle = "#5B4E73";
  g.fillText(date, 80, 772);
  g.fillStyle = "#2B2140";
  g.font = `600 40px "Baloo 2 Variable", "Noto Sans SC", sans-serif`;
  let y = 860;
  for (const line of lines.slice(0, 7)) {
    for (const part of wrap(g, line, W - 200)) {
      g.fillText(part, 120, y);
      y += 54;
    }
    g.beginPath();
    g.arc(92, y - 54 - 14, 8, 0, Math.PI * 2);
    g.fill();
    y += 10;
  }
  g.font = `600 28px "Baloo 2 Variable", "Noto Sans SC", sans-serif`;
  g.fillStyle = "#5B4E73";
  g.fillText(diaryFooter(!!recordOf(pet), lang), 80, H - 70);
  return await new Promise<Blob>((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error("no image"))), "image/png"),
  );
}

function wrap(g: CanvasRenderingContext2D, text: string, max: number): string[] {
  const cjk = /[\u3000-\u9fff]/.test(text);
  const parts = cjk ? Array.from(text) : text.split(" ");
  const out: string[] = [];
  let cur = "";
  for (const p of parts) {
    const next = cur ? (cjk ? cur + p : `${cur} ${p}`) : p;
    if (g.measureText(next).width > max && cur) {
      out.push(cur);
      cur = p;
    } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}

/** Row V: what you and the pet did on the village green today, as the board accepted it; nothing when nothing was done. */
function GreenLines({ lang, name }: { lang: Lang; name: string }) {
  const zh = lang === "zh";
  const page = readVillageDays()[localDayOf(now())] ?? {};
  // on Monday, what Sprout learned at the weekend's close, read from the board's history
  const monday = new Date(now()).getDay() === 1;
  const [learned, setLearned] = useState<Rule | null>(null);
  useEffect(() => {
    if (!monday || API_BASE === "") return;
    let live = true;
    void import("../game/village").then(async (v) => {
      const newest = (await v.readVillageHistory())?.[0];
      // only a week that closed in the last two days, and that had a winner
      if (live && newest?.winner && newest.lessons[0] && now() - weekClose(newest.week) < 2 * 86_400_000)
        setLearned(newest.lessons[0]);
    });
    return () => {
      live = false;
    };
  }, [monday]);
  const sprout = zh ? "小苗" : "Sprout";
  const said = (r: Rule) => {
    const c = chipsFor(villageProgram([]), r, zh ? "zh" : "en");
    return ruleSpoken(c.when, c.then, lang);
  };
  const lines: string[] = [];
  if (learned)
    lines.push(zh ? zhText`${sprout}这周学会了：${said(learned)}` : `This week ${sprout} learned: ${said(learned)}`);
  if (page.fed && page.petted)
    lines.push(
      zh
        ? zhText`我们去绿地喂了${sprout}，还摸了摸它。`
        : `${name} and I fed ${sprout} on the green, and petted it too.`,
    );
  else if (page.fed) lines.push(zh ? zhText`我们去绿地喂了${sprout}。` : `${name} and I fed ${sprout} on the green.`);
  else if (page.petted)
    lines.push(zh ? zhText`我们去绿地摸了摸${sprout}。` : `${name} and I petted ${sprout} on the green.`);
  for (const r of page.proposed ?? [])
    lines.push(zh ? zhText`我们给${sprout}提了一课：${said(r)}` : `We proposed a lesson for ${sprout}: ${said(r)}`);
  if (page.voted)
    lines.push(zh ? zhText`我们投票给了这一课：${said(page.voted)}` : `We voted for this lesson: ${said(page.voted)}`);
  if (!lines.length) return null;
  return (
    <>
      <p className="label">{zh ? "在村子绿地" : "On the village green"}</p>
      <ul className="diary-lines">
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </>
  );
}
