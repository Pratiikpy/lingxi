/**
 * Row V: recounts every village week from X Layer, as a stranger would, with no trust in Lingxi's server. VillageBook
 * gives each week's circuit and its tally's SHA-256; each tally file is fetched (from the server or a folder of saved
 * files), checked by checkVillageWeek (hash, every signature, the count, the winner), and Sprout's lessons are carried
 * week to week from none; each week's brain is compiled from them and compared byte for byte with the netlist the
 * processor holds for the recorded circuit. Exits non-zero on any problem.
 *
 *   pnpm exec tsx scripts/village-recount.mts [--deployment <json>] [--rpc <url>] [--api <url> | --files <dir>]
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Hex, createPublicClient, http } from "viem";
import type { Rule } from "@lingxi/brain";
import { compileProgram, netlistBytes } from "@lingxi/brain";
import { type Deployment, checkVillageWeek, circuitMatches, villageBookAbi, xLayer } from "@lingxi/chain";
import { villageProgram } from "@lingxi/game";

const arg = (n: string, f?: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] : f;
};

const ROOT = join(import.meta.dirname, "..");
const d = JSON.parse(
  readFileSync(arg("deployment") ?? join(ROOT, "packages/chain/deployments/xlayer.json"), "utf8"),
) as Deployment;
const rpc = arg("rpc", d.rpc) ?? "https://rpc.xlayer.tech";
const api = arg("api", "https://lingxi.knole.me");
const files = arg("files");
if (!d.villageBook) {
  console.log("VillageBook is not in this deployment: there is nothing to recount yet.");
  process.exit(0);
}
const pub = createPublicClient({ chain: { ...xLayer, rpcUrls: { default: { http: [rpc] } } }, transport: http(rpc) });

async function tallyOf(week: number): Promise<string> {
  if (files) {
    const f = join(files, `village-week-${week}.json`);
    if (!existsSync(f)) throw new Error(`no saved tally file ${f}`);
    return readFileSync(f, "utf8");
  }
  const r = await fetch(`${api}/api/village/tally/${week}`);
  if (!r.ok) throw new Error(`the tally file for week ${week} could not be fetched (${r.status})`);
  return r.text();
}

const n = Number(await pub.readContract({ address: d.villageBook, abi: villageBookAbi, functionName: "count" }));
let lessons: Rule[] = [];
let bad = 0;
console.log(`VillageBook ${d.villageBook}: ${n} week${n === 1 ? "" : "s"} recorded`);
for (let i = 0; i < n; i++) {
  const w = await pub.readContract({
    address: d.villageBook,
    abi: villageBookAbi,
    functionName: "weekAt",
    args: [BigInt(i)],
  });
  const week = Number(w.week);
  const check = await checkVillageWeek(await tallyOf(week), { week, tally: w.tally as Hex }, lessons);
  lessons = check.lessons;
  const bytes = netlistBytes(compileProgram(villageProgram(lessons)));
  const brainOk = await circuitMatches(pub, w.processor, w.circuitId, bytes);
  const t = check.tally;
  console.log(
    `week ${week} (${t?.label ?? "?"}): ${t?.proposals.length ?? 0} proposals, ${t?.votes.length ?? 0} votes ` +
      `(${check.keeperReads} verified), winner ${t?.result.winner ?? "none"}; circuit #${w.circuitId} ` +
      `${brainOk ? "is" : "is NOT"} the brain of ${lessons.length} lesson${lessons.length === 1 ? "" : "s"}; ` +
      `${check.ok ? "tally checks" : `PROBLEMS: ${JSON.stringify(check.problems)}`}`,
  );
  if (!check.ok || !brainOk) bad++;
}
console.log(bad ? `${bad} week(s) did not check` : "every week checks");
process.exit(bad ? 1 : 0);
