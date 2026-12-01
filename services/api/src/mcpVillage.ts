/**
 * Row V: the village pet for agents, read-only. `village_board` is this week on the green (its phase and when it
 * closes, the proposals with their votes, Sprout's lessons and circuit); `village_week` is one closed week, or the last,
 * with its tally's SHA-256, the record on X Layer and how to check it. Proposing and voting stay with players: each
 * needs a voter key's signature, which an agent tool cannot honestly give for someone.
 */
import { VILLAGE_LESSONS } from "@lingxi/game";
import { LINGXI_SITE } from "@lingxi/chain/site";
import { ToolArgsError, type ToolResult, only, text } from "./mcpResult";
import type { VillageStore } from "./village";

const WANT = ["idle", "eat", "play", "sleep", "explore", "sulk", "cuddle", "share"];

/** A rule in plain words, for a reader with no game open. */
const ruleWords = (r: { when: Record<string, number[]>; then: { want: number } }) =>
  `when ${Object.entries(r.when)
    .map(([k, v]) => `${k} is ${v.join(" or ")}`)
    .join(" and ")}, Sprout wants to ${WANT[r.then.want] ?? r.then.want}`;

export function villageBoardTool(args: Record<string, unknown>, village: VillageStore | undefined): ToolResult {
  only(args, []);
  if (!village) throw new Error("unavailable");
  const v = village.view();
  const closes = new Date(v.phase === "propose" ? v.votes : v.closes).toISOString();
  const phase =
    v.phase === "propose"
      ? `Proposals are open until ${closes}; voting runs to Sunday 20:00 Beijing time.`
      : v.phase === "vote"
        ? `Voting is open until ${closes}.`
        : "Voting has closed; the winner is being taped out on X Layer.";
  const top = v.proposals
    .slice()
    .sort((a, b) => b.votes - a.votes || b.verified - a.verified || a.at - b.at)
    .slice(0, 5)
    .map((p) => `${p.votes} vote(s), ${p.verified} verified: ${ruleWords(p.rule)}`);
  return text(
    `Week ${v.label} on the village green. ${phase} ${v.proposals.length} proposal(s) so far${top.length ? `; leading: ${top.join("; ")}` : ""}. ` +
      `Sprout knows ${v.lessons.length} of ${VILLAGE_LESSONS} lessons${v.circuitId ? `; its brain is circuit #${v.circuitId}` : ""}. ` +
      `Players propose and vote in the game, on the clearing (${LINGXI_SITE}/play.html).`,
    { ...v, play: `${LINGXI_SITE}/play.html` },
  );
}

export function villageWeekTool(args: Record<string, unknown>, village: VillageStore | undefined): ToolResult {
  only(args, ["week"]);
  if (args.week !== undefined && !(Number.isSafeInteger(args.week) && (args.week as number) >= 0))
    throw new ToolArgsError("week must be a whole number, for example 2970; leave it out for the last closed week");
  if (!village) throw new Error("unavailable");
  const weeks = village.history();
  const h = args.week === undefined ? weeks.at(-1) : weeks.find((w) => w.week === args.week);
  if (!h)
    return text(
      args.week === undefined ? "No village week has closed yet." : `Week ${String(args.week)} has not closed.`,
      { found: false },
      args.week !== undefined,
    );
  const c = h.closing;
  const winner = c.winner ? c.lessons?.[0] : undefined;
  const tally = `${LINGXI_SITE}/api/village/tally/${h.week}`;
  return text(
    `Week ${h.week}: ${h.proposals} proposal(s), ${h.votes} vote(s) (${h.verified} verified) from ${h.voters} voter key(s). ` +
      `${winner ? `Sprout learned: ${ruleWords(winner)}.` : "No winner; Sprout's brain stayed."} ` +
      `${c.circuitId ? `Its brain is circuit #${c.circuitId}. ` : ""}` +
      `The tally file's SHA-256 is ${c.sha}${c.recordTx ? ", recorded in VillageBook on X Layer" : ", not recorded on X Layer yet"}. ` +
      `Check it at ${LINGXI_SITE}/verify.html#village or with scripts/village-recount.mts.`,
    {
      found: true,
      week: h.week,
      proposals: h.proposals,
      votes: h.votes,
      verified: h.verified,
      voters: h.voters,
      winner: winner ?? null,
      circuitId: c.circuitId ?? null,
      sha256: c.sha ?? null,
      tapeTx: c.tapeTx ?? null,
      recordTx: c.recordTx ?? null,
      tally,
      verify: `${LINGXI_SITE}/verify.html#village`,
    },
  );
}
