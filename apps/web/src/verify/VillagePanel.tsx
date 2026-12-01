/**
 * Row V on the proof page (verify.html#village): Sprout's weeks, checked here in the browser. VillageBook on X Layer
 * gives every week's circuit and its tally's SHA-256; each tally file is fetched from Lingxi's server (the on-chain
 * copy asks the live site's), and every week is checked as a stranger would (checkVillageWeek: the hash, every
 * signature, the count, the winner), Sprout's lessons are carried from none, and each week's brain is compiled and
 * compared byte for byte with the circuit's netlist on the processor. Nothing here is taken from the server on trust.
 */
import { useState } from "react";
import type { Rule } from "@lingxi/brain";
import { deployment, publicClient } from "../game/network";
import { INDEXER } from "./indexer";
import { chipsFor } from "../play/ruleText";
import { ruleSpoken } from "../play/rowAct";

type Lang = "en" | "zh";

interface Row {
  week: number;
  label: string;
  proposals: number;
  votes: number;
  verified: number;
  winner: Rule | null;
  circuitId: string;
  tallyOk: boolean;
  brainOk: boolean;
  problems: string[];
}

const T = {
  en: {
    title: "The village pet's weeks",
    lede: "Sprout, the pet the whole town teaches: every Sunday the winning lesson joins its brain, taped out on X Layer and recorded in VillageBook with the SHA-256 of the week's tally file. Check every week here: each signature, the count, and that the circuit on chain is the brain those lessons make.",
    check: "Check every week",
    checking: "Checking…",
    none: "No week has been recorded yet.",
    noBook: "VillageBook is not deployed on this network yet.",
    unread: "X Layer or the tally files could not be read. Try again.",
    week: "{label}: {p} proposals, {v} votes ({f} verified)",
    noWinner: "No winner: the brain stayed.",
    winner: "Learned:",
    tallyOk: "tally checks",
    tallyBad: "tally does NOT check",
    brainOk: "circuit #{id} is this brain",
    brainBad: "circuit #{id} is NOT this brain",
    source:
      "Read from VillageBook {book} on X Layer; tally files from Lingxi's server, each checked against the hash on chain.",
  },
  zh: {
    title: "村宠的每一周",
    lede: "小苗是全镇一起教的宠物：每周日获胜的那一课加进它的大脑，在 X Layer 上流片，并连同本周计票文件的 SHA-256 记在 VillageBook 里。在这里核对每一周：每个签名、计票，以及链上的电路正是这些课程组成的大脑。",
    check: "核对每一周",
    checking: "核对中…",
    none: "还没有记录任何一周。",
    noBook: "这个网络上还没有部署 VillageBook。",
    unread: "读不到 X Layer 或计票文件，请再试一次。",
    week: "{label}：{p} 条提议，{v} 票（{f} 张认证）",
    noWinner: "没有获胜者：大脑不变。",
    winner: "学会了：",
    tallyOk: "计票核对通过",
    tallyBad: "计票核对不通过",
    brainOk: "#{id} 号电路正是这个大脑",
    brainBad: "#{id} 号电路不是这个大脑",
    source: "读自 X Layer 上的 VillageBook {book}；计票文件来自灵犀的服务器，每份都与链上的哈希核对。",
  },
} as const;

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k]));

export function VillagePanel({ lang }: { lang: Lang }) {
  const t = T[lang];
  const [rows, setRows] = useState<Row[] | null>(null);
  const [state, setState] = useState<"idle" | "checking" | "error">("idle");
  const said = (r: Rule) => {
    const c = chipsFor({ version: "LX-PET/1", memory: [], rules: [], otherwise: { want: 0, mood: 1 } }, r, lang);
    return ruleSpoken(c.when, c.then, lang);
  };
  const book = (deployment as { villageBook?: `0x${string}` } | undefined)?.villageBook;

  const run = async () => {
    if (!book) return;
    setState("checking");
    try {
      const [
        { checkVillageWeek, circuitMatches, villageBookAbi },
        { compileProgram, netlistBytes },
        { villageProgram },
      ] = await Promise.all([import("@lingxi/chain"), import("@lingxi/brain"), import("@lingxi/game")]);
      const n = Number(await publicClient.readContract({ address: book, abi: villageBookAbi, functionName: "count" }));
      let lessons: Rule[] = [];
      const out: Row[] = [];
      for (let i = 0; i < n; i++) {
        const w = await publicClient.readContract({
          address: book,
          abi: villageBookAbi,
          functionName: "weekAt",
          args: [BigInt(i)],
        });
        const week = Number(w.week);
        const r = await fetch(`${INDEXER}/api/village/tally/${week}`, { signal: AbortSignal.timeout(10_000) });
        if (!r.ok) throw new Error(`tally ${week}: ${r.status}`);
        const c = await checkVillageWeek(await r.text(), { week, tally: w.tally }, lessons);
        lessons = c.lessons;
        const brainOk = await circuitMatches(
          publicClient,
          w.processor,
          w.circuitId,
          netlistBytes(compileProgram(villageProgram(lessons))),
        );
        out.push({
          week,
          label: c.tally?.label ?? String(week),
          proposals: c.tally?.proposals.length ?? 0,
          votes: c.tally?.votes.length ?? 0,
          verified: c.keeperReads,
          winner: c.winner,
          circuitId: w.circuitId.toString(),
          tallyOk: c.ok,
          brainOk,
          problems: c.problems.map((p) => JSON.stringify(p)),
        });
      }
      setRows(out.reverse());
      setState("idle");
    } catch {
      setState("error");
    }
  };

  return (
    <section className="v-card" id="village" aria-label={t.title}>
      <h2>{t.title}</h2>
      <p className="v-note">{t.lede}</p>
      {!book ? (
        <p className="v-note">{t.noBook}</p>
      ) : (
        <>
          <button type="button" className="v-run" onClick={() => void run()} disabled={state === "checking"}>
            {state === "checking" ? t.checking : t.check}
          </button>
          {state === "error" && (
            <p className="v-err" role="alert">
              {t.unread}
            </p>
          )}
          {rows && rows.length === 0 && <p className="v-note">{t.none}</p>}
          {rows && rows.length > 0 && (
            <ol className="v-village">
              {rows.map((w) => (
                <li key={w.week}>
                  <p>
                    <b>{fill(t.week, { label: w.label, p: w.proposals, v: w.votes, f: w.verified })}</b>
                  </p>
                  <p className="v-note">{w.winner ? `${t.winner} ${said(w.winner)}` : t.noWinner}</p>
                  <p className={w.tallyOk && w.brainOk ? "v-ok" : "v-bad"}>
                    {w.tallyOk ? t.tallyOk : t.tallyBad} ·{" "}
                    {fill(w.brainOk ? t.brainOk : t.brainBad, { id: w.circuitId })}
                  </p>
                  {w.problems.length > 0 && (
                    <ul className="v-note">
                      {w.problems.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ol>
          )}
          <p className="v-note">{fill(t.source, { book })}</p>
        </>
      )}
    </section>
  );
}
