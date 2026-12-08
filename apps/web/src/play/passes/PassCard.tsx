/**
 * The season pass card (plan 47 A4): on the season sheet from the home screen's season line, and as the "季票" section
 * of the shops. It shows this season's pass on the player's own pet (the whole outfit set and its title), the two home
 * pieces and the courtyard's picture, then the price; buys it for this wallet or for a friend's address at the price
 * shown, and says plainly why anything did not happen. The other seasons say when they are next on sale. Inside
 * Telegram it explains that buying needs a wallet; a player with no wallet sees it all, with one line on why one is
 * needed. Everything shown is read from SeasonPass on X Layer; nothing here changes how a pet thinks or plays.
 */
import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { formatEther, isAddress } from "viem";
import {
  SEASON_DECOR,
  SEASON_SET_OF,
  SEASON_SETS,
  SEASON_WEARABLES,
  boundingBox,
  drawPet,
  type Outfit,
  wearOverlay,
} from "@lingxi/art";
import { type Pet, stageOf } from "@lingxi/game";
import type { PassEdition, PassSeason } from "@lingxi/chain";
import { useLang } from "../../i18n";
import { play } from "../../game/sound";
import { explorerTx, injected } from "../../game/network";
import { inTelegram } from "../../game/telegram";
import { walletNeeded } from "../../game/move";
import { now } from "../../game/gameClock";
import { useOwnFounder } from "../../game/founderMarks";
import { courtyardBgs, passWallet, passesOn, useYardUi } from "../../game/passesHere";
import {
  buySeasonPass,
  checkPassWallet,
  followPassPurchase,
  editionNow,
  nextOnSale,
  readHeld,
  readPasses,
  seasonTurns,
  usePasses,
} from "../../game/passes";
import { passProblem } from "../../game/paidProblem";
import { paletteOf } from "../../scene/palette";
import { decorArt } from "../../scene/decorArt";
import { DecorIcon } from "../DecorBar";
import { Sprite } from "../Sprite";
import { paidText } from "./paidWords";
import "./passes.css";
import { zhText } from "../../i18n/spaced";

type Lang = "en" | "zh";

const SET_OF: Readonly<Record<string, string>> = SEASON_SET_OF;
const SEASON_NAME: Record<PassSeason, [string, string]> = {
  blossom: ["Blossom", "花开"],
  lantern: ["Lantern", "灯笼"],
  harvest: ["Harvest", "丰收"],
  frost: ["Frost", "霜雪"],
};

interface CardNote {
  text: string;
  tx?: string;
  ok: boolean;
}

/**
 * P47-15: a friend's whole address, in groups of four after the 0x, for reading before paying: at 390 px the field shows
 * only its last characters. Null until the field holds a well-formed address.
 */
export function fullAddress(v: string): string | null {
  const a = v.trim();
  if (!isAddress(a, { strict: false })) return null;
  const groups = a.slice(2).match(/.{1,4}/g) ?? [];
  return `0x ${groups.join(" ")}`;
}
/** a purchase under way and its answer: kept outside the card, so a redraw (the sheet's language, a reload of the
 * passes) keeps them, and only one purchase runs at a time */
const useCardWork = create<{ busy: null | "buy" | "check"; step: string; note: CardNote | null }>(() => ({
  busy: null,
  step: "",
  note: null,
}));

/** A season's day, in UTC: the world's seasons (and the contract's) turn at midnight UTC. */
const day = (ms: number, lang: Lang) =>
  new Date(ms).toLocaleDateString(lang === "zh" ? "zh-CN" : "en", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

/** The player's pet in a season's whole set, as it would look with the pass. */
function PetInSet({ pet, season }: { pet: Pet; season: PassSeason }) {
  const founder = useOwnFounder(pet);
  const set = SET_OF[season];
  const art = useMemo(() => {
    const st = stageOf(pet, now());
    const drawn = (st === "elder" ? "adult" : st) as "baby" | "child" | "teen" | "adult";
    const outfit: Outfit = Object.fromEntries(SEASON_WEARABLES.filter((w) => w.set === set).map((w) => [w.slot, w.id]));
    const canvas = drawPet(pet.line, drawn, { expression: "sparkly", ...(pet.form ? { form: pet.form } : {}) });
    const overlay = wearOverlay(canvas, pet.line, drawn, outfit, 0, pet.form);
    const b = boundingBox(canvas);
    const xs = [b.x, b.x + b.w - 1, ...overlay.map((o) => o[0])];
    const ys = [b.y, b.y + b.h - 1, ...overlay.map((o) => o[1])];
    const x0 = Math.max(0, Math.min(...xs) - 1);
    const y0 = Math.max(0, Math.min(...ys) - 1);
    const crop = {
      x: x0,
      y: y0,
      w: Math.min(canvas.w, Math.max(...xs) + 2) - x0,
      h: Math.min(canvas.h, Math.max(...ys) + 2) - y0,
    };
    return { canvas, overlay, crop };
  }, [pet, set]);
  return (
    <Sprite
      canvas={art.canvas}
      palette={paletteOf(pet.line, founder)}
      scale={3}
      overlay={art.overlay}
      crop={art.crop}
      label={pet.name}
    />
  );
}

/** One season's pass: what it gives, drawn. */
function PassContents({ season, pet, lang }: { season: PassSeason; pet: Pet | null; lang: Lang }) {
  const L = (en: string, zh: string) => (lang === "zh" ? zh : en);
  const set = SET_OF[season];
  const title = set ? SEASON_SETS[set] : undefined;
  const yard = courtyardBgs(season);
  const pieces = SEASON_DECOR.filter((d) => d.set === set);
  const wearables = SEASON_WEARABLES.filter((w) => w.set === set);
  return (
    <div className="pass-gives">
      <div className="pass-yard">
        {yard && (
          <img
            className="pixel"
            src={yard.evening}
            alt={L(`The ${SEASON_NAME[season][0]} courtyard`, zhText`${SEASON_NAME[season][1]}小院`)}
            width={128}
            height={128}
            loading="lazy"
          />
        )}
        {pet && (
          <span className="pass-pet">
            <PetInSet pet={pet} season={season} />
          </span>
        )}
      </div>
      <ul className="pass-list">
        {title && (
          <li>
            <b>{L(`“${title.title.en}” outfit`, zhText`「${title.title.zh}」整套衣服`)}</b>
            <span className="small">{wearables.map((w) => w.name[lang]).join(L(" · ", "、"))}</span>
          </li>
        )}
        <li>
          <b>{L("Two home pieces", "两件家具")}</b>
          <span className="pass-pieces">
            {pieces.map((p) => {
              const art = decorArt(p.id);
              return (
                <span key={p.id} className="pass-piece">
                  {art && <DecorIcon rows={art.rows} colors={art.colors} />}
                  <span className="small">{p.name[lang]}</span>
                </span>
              );
            })}
          </span>
        </li>
        <li>
          <b>{L(`The ${SEASON_NAME[season][0]} courtyard`, zhText`${SEASON_NAME[season][1]}小院`)}</b>
          <span className="small">
            {L(
              "A second face of home behind the house, with eight spaces of its own. Friends who visit can step in.",
              "屋后的另一面家，有自己的 8 个摆放位置。来做客的朋友也能走进来。",
            )}
          </span>
        </li>
      </ul>
    </div>
  );
}

export function PassCard({ pet, where }: { pet: Pet | null; where: "sheet" | "shop" }) {
  const lang = useLang((s) => s.lang) as Lang;
  const L = (en: string, zh: string) => (lang === "zh" ? zh : en);
  const editions = usePasses((s) => s.editions);
  const state = usePasses((s) => s.state);
  const season = usePasses((s) => s.season);
  const wallet = usePasses((s) => s.wallet);
  const heldHere = usePasses((s) => (s.wallet ? (s.held[s.wallet] ?? null) : null));
  const busy = useCardWork((s) => s.busy);
  const step = useCardWork((s) => s.step);
  const note = useCardWork((s) => s.note);
  const setNote = (n: CardNote | null) => useCardWork.setState({ note: n });
  const [gift, setGift] = useState(false);
  const [friend, setFriend] = useState("");

  useEffect(() => {
    void readPasses();
    // the wallet a pass was bought with or checked from on this device: what it holds is said without asking it again
    const known = usePasses.getState().wallet ?? passWallet();
    if (known) {
      usePasses.setState({ wallet: known });
      void readHeld(known);
    }
  }, []);
  if (!passesOn()) return null;

  const telegram = inTelegram();
  const noWallet = !telegram && !injected() && !import.meta.env.VITE_DEV_KEY;
  const current = editions ? editionNow(editions, season) : null;
  const mine = !!current && !!heldHere?.includes(current.season);
  const others = (editions ?? []).filter((e) => e.id !== current?.id);
  const okb = (e: PassEdition) => formatEther(e.price);
  const txLink = note?.tx ? explorerTx(note.tx) : null;

  const check = async () => {
    play("tap");
    useCardWork.setState({ busy: "check", note: null });
    try {
      const got = await checkPassWallet();
      setNote({
        ok: true,
        text: got.seasons.length
          ? L(
              `This wallet holds the ${got.seasons.map((s) => SEASON_NAME[s][0]).join(" and ")} pass${got.seasons.length > 1 ? "es" : ""}. Its pieces are in the wardrobe and on the Decorate shelf.`,
              zhText`这个钱包有${got.seasons.map((s) => SEASON_NAME[s][1]).join("、")}季票。物件在衣橱和「布置」里。`,
            )
          : L("This wallet holds no season pass yet.", "这个钱包还没有季票。"),
      });
    } catch (e) {
      setNote({ ok: false, text: paidText(passProblem(e), lang) });
    }
    useCardWork.setState({ busy: null });
  };

  const buy = async () => {
    if (!current) return;
    play("tap");
    const to = gift ? friend.trim() : null;
    useCardWork.setState({ busy: "buy", note: null });
    try {
      const out = await buySeasonPass(current.id, current.price, to, (s) =>
        useCardWork.setState({
          step:
            s === "wallet"
              ? L("Opening your wallet on X Layer…", "正在 X Layer 上打开钱包……")
              : L(
                  `Confirm in your wallet: ${okb(current)} OKB plus a small network fee.`,
                  zhText`请在钱包里确认：${okb(current)} OKB，另加一点网络费。`,
                ),
        }),
      );
      play("success");
      setNote({ ok: true, tx: out.tx, text: boughtText(current.season, out.self, out.to) });
      if (out.self) setGift(false);
    } catch (e) {
      const problem = passProblem(e);
      if (problem === "stillPending" && e instanceof Error && "tx" in e && typeof e.tx === "string") {
        // HB8-18: sent and not confirmed yet. Said so, with the transaction, and the purchase stays under way (no
        // second Buy) while it is followed; once X Layer confirms it the card says whose pass it is
        const who = usePasses.getState().wallet;
        const receiver = (to ?? who ?? "").toLowerCase();
        const self = !!who && receiver === who.toLowerCase();
        setNote({ ok: true, tx: e.tx, text: paidText("stillPending", lang) });
        useCardWork.setState({ step: "" });
        if (receiver && (await followPassPurchase(e.tx, receiver, self))) {
          play("success");
          setNote({ ok: true, tx: e.tx, text: boughtText(current.season, self, receiver) });
          if (self) setGift(false);
        }
      } else {
        play("error");
        setNote({ ok: false, text: paidText(problem, lang) });
      }
    }
    useCardWork.setState({ busy: null, step: "" });
  };
  const boughtText = (season: PassSeason, self: boolean, to: string) => {
    const name = SEASON_NAME[season];
    return self
      ? L(
          `The ${name[0]} pass is yours for good. Its outfit is in the wardrobe, its two pieces are on the Decorate shelf, and “Courtyard” is at home.`,
          zhText`${name[1]}季票永远是你的了。衣服在衣橱里，两件家具在「布置」里，家里多了「小院」。`,
        )
      : L(
          `The ${name[0]} pass is on its way to ${to.slice(0, 6)}…${to.slice(-4)}: its pieces and courtyard open in their game.`,
          zhText`${name[1]}季票已经送到 ${to.slice(0, 6)}…${to.slice(-4)}：物件和小院会出现在对方的游戏里。`,
        );
  };

  return (
    <section
      className={`pass-card pass-${where}`}
      data-season={current?.season ?? undefined}
      aria-labelledby={`pass-h-${where}`}
    >
      <p className="pass-title" id={`pass-h-${where}`}>
        {L("Season pass", "季票")}
        {current && (
          <span className="pass-season"> · {L(SEASON_NAME[current.season][0], SEASON_NAME[current.season][1])}</span>
        )}
      </p>
      <p className="small pass-what">
        {L(
          "Bought once, kept for good: the season's outfit, two home pieces and its courtyard. A look, never power; nothing expires.",
          "买一次，永远拥有：这一季的衣服、两件家具和它的小院。只是好看，不加任何能力；不会过期。",
        )}
      </p>
      {state === "error" && !editions ? (
        <p className="small" role="status">
          {L("The passes couldn't be read just now. ", "暂时读不到季票。")}
          <button type="button" className="link" onClick={() => void readPasses()}>
            {L("Try again", "再试一次")}
          </button>
        </p>
      ) : !editions ? (
        <p className="small thinking-dots" aria-live="polite">
          {L("Reading the passes from X Layer", "正在从 X Layer 读取季票")}
        </p>
      ) : !current ? (
        <p className="small">
          {L(
            "There is no pass for this season yet. The free things of the season are all here.",
            "这一季还没有季票。这一季的免费内容都在。",
          )}
        </p>
      ) : (
        <>
          <PassContents season={current.season} pet={pet} lang={lang} />
          <p className="pass-terms">
            <b>{L(`${okb(current)} OKB, once`, zhText`${okb(current)} OKB，一次`)}</b>
            <span className="small">
              {L(
                ` · on sale to the season's last day, ${day(seasonTurns() - 1, lang)}`,
                zhText` · 当季出售，到 ${day(seasonTurns() - 1, lang)} 为止`,
              )}
            </span>
          </p>
          {mine && !gift ? (
            <p className="small pass-held" role="status">
              {L(
                "Your wallet holds this pass. Its pieces are in the wardrobe and on the Decorate shelf. You can still buy one for a friend.",
                "你的钱包已经有这张季票了。物件在衣橱和「布置」里。你还可以买一张送给朋友。",
              )}{" "}
              <button type="button" className="link" onClick={() => (play("tap"), setGift(true))}>
                {L("Buy for a friend", "买给朋友")}
              </button>
            </p>
          ) : telegram ? (
            <div className="pass-tg">
              <p className="small">
                {L(
                  "Buying needs a wallet, and Telegram has none. Open Lingxi in your browser to buy; your pets come with you.",
                  "购买需要钱包，Telegram 里没有。请在浏览器里打开灵犀来买；你的宠物会一起带过去。",
                )}
              </p>
              <button type="button" className="btn primary" onClick={() => (play("tap"), walletNeeded())}>
                {L("Open in the browser", "在浏览器里打开")}
              </button>
            </div>
          ) : (
            <div className="pass-buy">
              <div className="pass-for" role="radiogroup" aria-label={L("Who it is for", "买给谁")}>
                {[false, true].map((g) => (
                  <button
                    key={String(g)}
                    type="button"
                    role="radio"
                    aria-checked={gift === g}
                    className={gift === g ? "on" : ""}
                    onClick={() => (play("tap"), setGift(g))}
                  >
                    {g ? L("A friend", "送朋友") : L("Me", "自己")}
                  </button>
                ))}
              </div>
              {gift && (
                <label className="pass-friend">
                  <span className="small">{L("Your friend's wallet address", "朋友的钱包地址")}</span>
                  <input
                    value={friend}
                    onChange={(e) => setFriend(e.target.value)}
                    placeholder="0x…"
                    inputMode="text"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={42}
                  />
                  {fullAddress(friend) && (
                    <span className="pass-friend-full" data-testid="friend-full">
                      <span className="small">{L("The pass goes to:", "季票送到：")}</span>
                      <code>{fullAddress(friend)}</code>
                    </span>
                  )}
                </label>
              )}
              <button
                type="button"
                className="btn primary"
                disabled={busy !== null || (gift && friend.trim().length === 0)}
                onClick={() => void buy()}
              >
                {busy === "buy"
                  ? L("Buying…", "购买中……")
                  : gift
                    ? L(`Buy as a gift · ${okb(current)} OKB`, zhText`买来送人 · ${okb(current)} OKB`)
                    : L(`Buy the pass · ${okb(current)} OKB`, zhText`买季票 · ${okb(current)} OKB`)}
              </button>
              {noWallet && (
                <p className="small pass-nowallet">
                  {L(
                    "Buying needs a wallet on X Layer, because the pass is kept there in your name. Open Lingxi in the OKX Wallet app, or a browser with a wallet.",
                    "购买需要 X Layer 上的钱包，因为季票以你的名义存在那里。请在 OKX 钱包应用里打开灵犀，或用装了钱包的浏览器。",
                  )}
                </p>
              )}
            </div>
          )}
          {!telegram && !mine && (
            <p className="small">
              <button type="button" className="link" disabled={busy !== null} onClick={() => void check()}>
                {busy === "check"
                  ? L("Checking…", "查看中……")
                  : wallet
                    ? L("Check my wallet again", "再查一次我的钱包")
                    : L("Already have a pass? Check my wallet", "已经有季票？查看我的钱包")}
              </button>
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
        <p className={`small pass-note ${note.ok ? "ok" : "bad"}`} role={note.ok ? "status" : "alert"}>
          {note.text}{" "}
          {txLink && (
            <a href={txLink} target="_blank" rel="noopener noreferrer">
              {L("See the transaction", "查看交易")}
            </a>
          )}
          {note.ok && mine && where === "sheet" && (
            <>
              {" "}
              <button
                type="button"
                className="link"
                onClick={() => (play("tap"), useYardUi.setState({ seasonSheet: false, inYard: true }))}
              >
                {L("Step into the courtyard", "去小院看看")}
              </button>
            </>
          )}
        </p>
      )}
      {others.length > 0 && (
        <ul className="pass-others">
          {others.map((e) => (
            <li key={e.id} className="small">
              <b>{L(`${SEASON_NAME[e.season][0]} pass`, zhText`${SEASON_NAME[e.season][1]}季票`)}</b>
              {heldHere?.includes(e.season)
                ? L(" · yours", " · 已拥有")
                : L(
                    ` · on sale from ${day(nextOnSale(e.season), lang)}`,
                    zhText` · ${day(nextOnSale(e.season), lang)} 起出售`,
                  )}
            </li>
          ))}
        </ul>
      )}
      <p className="small pass-fine">
        {L(
          "Paid in OKB on X Layer. The pieces are items you can resell on the market; the courtyard stays with the pass.",
          "在 X Layer 上用 OKB 支付。物件是可以在市场上转卖的道具；小院跟着季票走。",
        )}
      </p>
    </section>
  );
}
