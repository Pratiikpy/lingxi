/**
 * Row V on the numbers page: this week on the village green and the weeks closed before it, from Lingxi's server
 * (/api/village and its history); each week's tally is checked against X Layer on the proof page.
 */
import type { Row, Section } from "./NumbersApp";
import { zhText } from "../i18n/spaced";

/** Row V: this week on the village green and the weeks closed before it, as Lingxi's server holds them. */
export interface VillageNumbers {
  now: { label: string; phase: string; proposals: { votes: number; verified: number }[] };
  weeks: {
    week: number;
    label: string;
    proposals: number;
    votes: number;
    verified: number;
    voters: number;
    circuitId: string | null;
  }[];
}

const PHASE: Record<string, [string, string]> = {
  propose: ["proposals open", "提议中"],
  vote: ["voting", "投票中"],
  closed: ["being counted", "计票中"],
};

export function villageRows(v: VillageNumbers): Section {
  const votes = v.now.proposals.reduce((a, p) => a + p.votes, 0);
  const verified = v.now.proposals.reduce((a, p) => a + p.verified, 0);
  const phase = PHASE[v.now.phase] ?? [v.now.phase, v.now.phase];
  return {
    title: ["The village pet", "村宠"],
    items: [
      {
        label: [`This week, ${v.now.label}`, zhText`本周，${v.now.label}`],
        value: `${v.now.proposals.length} / ${votes}`,
        counts: [
          `Proposals / votes so far (${verified} verified), ${phase[0]}. Each week's tally file and its hash on X Layer are checked on the proof page.`,
          zhText`目前的提议 / 票数（其中 ${verified} 张认证），${phase[1]}。每周的计票文件及其在 X Layer 上的哈希可在证明页核对。`,
        ],
      },
      ...v.weeks
        .slice(-4)
        .reverse()
        .map(
          (w): Row => ({
            label: [`Week ${w.label}`, zhText`${w.label} 周`],
            value: `${w.proposals} / ${w.votes}`,
            counts: [
              `Proposals / votes (${w.verified} verified) from ${w.voters} voter key${w.voters === 1 ? "" : "s"}${w.circuitId ? `; Sprout's brain: circuit #${w.circuitId}` : ""}.`,
              zhText`提议 / 票数（其中 ${w.verified} 张认证），来自 ${w.voters} 个投票密钥${w.circuitId ? zhText`；小苗的大脑：#${w.circuitId} 号电路` : ""}。`,
            ],
          }),
        ),
    ],
  };
}
