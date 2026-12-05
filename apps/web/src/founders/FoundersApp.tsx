/**
 * The founders' wall (plan 47 A3): every pet made a founder with a founder egg, lowest number first, each in its line's
 * dawn colours with its number, its name and the day it became a founder, and links to its proof and to the egg's
 * transaction on X Layer. Read from the server's index of FounderEggs' events (GET /api/founders), which anyone can
 * re-read from the chain; each pet's own proof page reads its number from the contract itself. The same wall opens from
 * the landing page and from the plaque in the Clearing.
 */
import { startTransition, useEffect, useMemo, useState } from "react";
import { boundingBox, drawPet } from "@lingxi/art";
import { formatEther } from "viem";
import { useLang } from "../i18n";
import { SiteFoot } from "../SiteFoot";
import { usePageMeta } from "../i18n/pageMeta";
import { paletteOf, asLine } from "../scene/palette";
import { Sprite } from "../play/Sprite";
import { Named } from "../play/Named";
import { FOUNDER_SHELL, drawEgg } from "@lingxi/art";
import "../agents/agents.css";
import "./founders.css";
import { sitePage } from "@lingxi/chain/site";
import { API_BASE } from "../game/apiBase";
import { readJson } from "../game/readJson";
import { type FounderEntry, type FoundersAnswer, foundersFrom } from "./wall";
import { zhText } from "../i18n/spaced";

const API = API_BASE;
const TX = (tx: string) => `https://www.oklink.com/xlayer/tx/${tx}`;
type Lang = "en" | "zh";

/** A founder in its dawn colours, grown, cropped to its body. */
function DawnArt({ line }: { line: string }) {
  const l = asLine(line);
  const { canvas, crop } = useMemo(() => {
    const c = drawPet(l, "adult", { expression: "happy" });
    const b = boundingBox(c);
    return {
      canvas: c,
      crop: { x: Math.max(0, b.x - 1), y: Math.max(0, b.y - 1), w: Math.min(c.w, b.w + 2), h: Math.min(c.h, b.h + 2) },
    };
  }, [l]);
  return <Sprite canvas={canvas} palette={paletteOf(l, 1)} scale={3} crop={crop} />;
}

/** The dawn-shell egg, for the empty wall. */
function EggArt() {
  const canvas = useMemo(() => drawEgg("coral", 0), []);
  return <Sprite canvas={canvas} palette={FOUNDER_SHELL} scale={3} />;
}

const dayOf = (sec: number, lang: Lang) =>
  new Date(sec * 1000).toLocaleDateString(lang === "zh" ? "zh-CN" : "en", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

function FounderCard({ f, supply, lang }: { f: FounderEntry; supply: number; lang: Lang }) {
  const L = (en: string, zh: string) => (lang === "zh" ? zh : en);
  return (
    <li className="fw-card">
      <span className="fw-num">#{f.number}</span>
      <span className="fw-art">
        <DawnArt line={f.line ?? "gentle"} />
      </span>
      <Named as="strong" name={f.name || L(`Pet #${f.petId}`, zhText`宠物 #${f.petId}`)} />
      <span className="fw-meta">
        {L(`Founder #${f.number} / ${supply}`, zhText`创始 #${f.number} / ${supply}`)}
        <br />
        {f.hatched ? L("Hatched from its egg", "从创始蛋孵出") : L("Crowned with its egg", "用创始蛋加冕")}
        {f.at ? ` · ${dayOf(f.at, lang)}` : ""}
      </span>
      <span className="fw-links">
        <a href={`verify.html#${f.petId}`}>{L("Proof", "证明")}</a>
        <a href={TX(f.tx)} target="_blank" rel="noopener noreferrer">
          {L("On X Layer", "链上交易")}
        </a>
      </span>
    </li>
  );
}

export function FoundersApp() {
  const { lang, toggle } = useLang();
  const L = (en: string, zh: string) => (lang === "zh" ? zh : en);
  usePageMeta("founders");
  return (
    <main className="agents founders">
      <header className="v-head">
        <a href="index.html" className="v-brand">
          Lingxi · 灵犀
        </a>
        <button type="button" className="v-lang" onClick={toggle}>
          {lang === "en" ? "中文" : "EN"}
        </button>
      </header>
      <h1>{L("The founders' wall", "创始者名录")}</h1>
      <FoundersWall lang={lang as Lang} />
      <SiteFoot lang={lang as Lang} />
    </main>
  );
}

/** The wall itself: what it is, the sale's numbers, every founder. */
function FoundersWall({ lang }: { lang: Lang }) {
  const L = (en: string, zh: string) => (lang === "zh" ? zh : en);
  const [data, setData] = useState<FoundersAnswer | null>(null);
  // the on-chain copy has no indexer of its own; the wall is read on the full site
  const [err, setErr] = useState(!API);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!API) return;
    readJson<unknown>(`${API}/api/founders`)
      .then((j) => {
        const got = foundersFrom(j);
        startTransition(() => (got ? setData(got) : setErr(true)));
      })
      .catch(() => setErr(true));
  }, [tries]);
  const tryAgain = () => {
    setErr(false);
    setTries((n) => n + 1);
  };
  const sale = data?.sale ?? null;
  const supply = sale?.supply ?? 419;

  return (
    <div className="founders fw-wall">
      <p className="ag-lede">
        {L(
          "A numbered run of founder eggs for Lingxi's first supporters. Each egg made one pet a founder: it wears its line's dawn colours for life, drawn by the chain's own renderer, and changes nothing but its look. Read from FounderEggs on X Layer, which anyone can re-read.",
          "给灵犀最早支持者的一批编号创始蛋。每颗蛋让一只宠物成为创始宠物：它一辈子穿着本系的晨曦配色，由链上的渲染合约画出，除了样子什么都不变。数据读自 X Layer 上的 FounderEggs，任何人都能重新核对。",
        )}
      </p>

      {err && (
        <p className="ag-card" role={API ? "alert" : undefined}>
          {API
            ? L(
                "The wall couldn't be read just now. The chain's events are still there. ",
                "暂时读不到这面墙。链上事件还在。",
              )
            : L(
                "The wall is read from FounderEggs' events by Lingxi's indexer, which this on-chain copy doesn't use. ",
                "这面墙由灵犀的索引器从 FounderEggs 的事件读出，这份链上版本不使用它。",
              )}
          {API ? (
            <button type="button" className="v-run tl-retry" onClick={tryAgain}>
              {L("Try again now", "现在再试")}
            </button>
          ) : (
            <a href={sitePage("founders.html")} target="_blank" rel="noopener noreferrer" className="tap">
              {L("See it on lingxi.knole.me", "到 lingxi.knole.me 查看")}
            </a>
          )}
        </p>
      )}
      {!data && !err && (
        <p className="ag-card tl-loading" role="status">
          {L("Reading the chain…", "正在读取链上记录……")}
        </p>
      )}

      {data && (
        <>
          <dl className="tl-stats fw-stats">
            <div>
              <dt>{L("Founders", "创始宠物")}</dt>
              <dd>{data.founders.length}</dd>
            </div>
            {sale && (
              <>
                <div>
                  <dt>{L("Eggs left", "剩余的蛋")}</dt>
                  <dd>
                    {sale.left} / {sale.supply}
                  </dd>
                </div>
                <div>
                  <dt>{L("Price", "价格")}</dt>
                  <dd>{formatEther(BigInt(sale.price))} OKB</dd>
                </div>
              </>
            )}
          </dl>
          {sale && sale.phase !== "closed" && (
            <p className="small fw-sale">
              {sale.phase === "before"
                ? L(
                    `The sale opens ${dayOf(sale.opens, lang)}; the first day is for TapeOut holders.`,
                    zhText`${dayOf(sale.opens, lang)} 开售；第一天只给 TapeOut 持有人。`,
                  )
                : L(
                    `On sale until ${dayOf(sale.closes, lang)}, in the game's shop. `,
                    zhText`在游戏的商店里发售，到 ${dayOf(sale.closes, lang)} 结束。`,
                  )}
              <a href="play.html">{L("Open the game", "打开游戏")}</a>
            </p>
          )}
          {data.founders.length ? (
            <ol className="fw-grid" aria-label={L("Every founder, lowest number first", "全部创始宠物，按编号排列")}>
              {data.founders.map((f) => (
                <FounderCard key={f.number} f={f} supply={supply} lang={lang} />
              ))}
            </ol>
          ) : (
            <div className="ag-card fw-empty">
              <EggArt />
              <p>
                {!data.contract
                  ? L(
                      "The founder eggs aren't on X Layer yet. The wall fills as the first founders are made.",
                      "创始蛋还没上 X Layer。第一批创始宠物诞生后，这面墙就会填满。",
                    )
                  : L(
                      "No founders yet. The first pet hatched from or crowned with a founder egg will be #1 here.",
                      "还没有创始宠物。第一只用创始蛋孵化或加冕的宠物会出现在这里。",
                    )}
              </p>
            </div>
          )}
          <p className="small">
            {L(
              "A founder's little ones are born ordinary pets. Unused eggs are ordinary NFTs that can be given or sold; using one cannot be undone.",
              "创始宠物的孩子生来是普通宠物。没用过的蛋是普通 NFT，可以送人或卖掉；用掉就不能退回。",
            )}
          </p>
        </>
      )}
    </div>
  );
}
