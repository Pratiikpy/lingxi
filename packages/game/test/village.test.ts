/**
 * Row V, the village pet (BUILD-STATUS 399): the rules every side shares (the server, the game, the proof page and
 * anyone's recount): the week and its phases in Beijing time, a proposal cleaned and checked, the count and its tie
 * rules, the 24-lesson window, and the tally file with its SHA-256.
 */
import { describe, expect, it } from "vitest";
import { STARTERS, encodeSenses } from "@lingxi/brain";
import {
  VILLAGE_LESSONS,
  checkProposal,
  cleanVillageRule,
  countVotes,
  nextLessons,
  tallyFile,
  tallySha256,
  sproutSenses,
  villageDay,
  villageMessage,
  villagePhase,
  villageProgram,
  villageWeek,
  weekClose,
} from "../src/village";

const BJ = 8 * 3600_000;
/** a moment given in Beijing time */
const bj = (y: number, mo: number, d: number, h = 0, mi = 0) => Date.UTC(y, mo - 1, d, h, mi) - BJ;
const RULES = [...STARTERS.bold.rules, ...STARTERS.curious.rules];
/** 32 different lessons, one per situation: how hungry, the time of day, and whether you are there */
const LESSONS = Array.from({ length: 32 }, (_, i) =>
  cleanVillageRule({
    when: { hunger: [i % 4], time: [(i >> 2) % 4], owner: [i >> 4] },
    then: { want: 1 + (i % 7), mood: i % 4 },
  }),
);

describe("the village week, in Beijing time", () => {
  it("runs Monday 00:00 to Monday 00:00 Beijing time, numbered from the Unix epoch's first Monday", () => {
    const mon = bj(2026, 11, 30); // a Monday
    const w = villageWeek(mon);
    expect(villageWeek(mon - 1).no).toBe(w.no - 1);
    expect(villageWeek(bj(2026, 12, 6, 23, 59)).no).toBe(w.no);
    expect(villageWeek(bj(2026, 12, 7)).no).toBe(w.no + 1);
    expect(w.label).toBe("2026-W49");
  });

  it("proposals Monday to Friday, votes Saturday and Sunday until 20:00, then closed until Monday", () => {
    expect(villagePhase(bj(2026, 11, 30, 0, 0))).toBe("propose");
    expect(villagePhase(bj(2026, 12, 4, 23, 59))).toBe("propose");
    expect(villagePhase(bj(2026, 12, 5, 0, 0))).toBe("vote");
    expect(villagePhase(bj(2026, 12, 6, 19, 59))).toBe("vote");
    expect(villagePhase(bj(2026, 12, 6, 20, 0))).toBe("closed");
    expect(villagePhase(bj(2026, 12, 6, 23, 59))).toBe("closed");
    expect(weekClose(villageWeek(bj(2026, 12, 1)).no)).toBe(bj(2026, 12, 6, 20, 0));
  });
});

describe("a proposal", () => {
  it("is cleaned from untrusted JSON into a rule, or refused", () => {
    expect(cleanVillageRule(RULES[0])).toEqual(RULES[0]);
    expect(() => cleanVillageRule({ when: "anything", then: 3 })).toThrow();
    expect(() => cleanVillageRule(null)).toThrow();
  });

  it("must fit the village brain and be new", () => {
    expect(checkProposal(RULES[0]!, [], []).ok).toBe(true);
    expect(checkProposal(RULES[0]!, [RULES[0]!], [])).toMatchObject({ ok: false, reason: "duplicate" });
    expect(checkProposal(RULES[1]!, [], [RULES[1]!])).toMatchObject({ ok: false, reason: "duplicate" });
  });

  it("is checked against the brain it would join: the window keeps 24, so a full brain still accepts one", () => {
    const full = LESSONS.slice(0, VILLAGE_LESSONS);
    expect(VILLAGE_LESSONS).toBe(24);
    expect(checkProposal(LESSONS[30]!, full.slice(0, 23), []).ok).toBe(true);
    expect(checkProposal(LESSONS[30]!, full, []).ok, "a full brain: the oldest makes way").toBe(true);
    expect(checkProposal(full[5]!, full, [])).toMatchObject({ ok: false, reason: "duplicate" });
  });
});

describe("the count", () => {
  const props = [
    { id: "a", at: 100 },
    { id: "b", at: 50 },
    { id: "c", at: 10 },
  ];
  it("most votes wins", () => {
    const r = countVotes(props, [
      { proposal: "a", verified: false },
      { proposal: "a", verified: false },
      { proposal: "b", verified: true },
    ]);
    expect(r.winner).toBe("a");
    expect(r.counts).toEqual({
      a: { votes: 2, verified: 0 },
      b: { votes: 1, verified: 1 },
      c: { votes: 0, verified: 0 },
    });
  });
  it("a tie goes to more verified votes, then to the earlier proposal", () => {
    expect(
      countVotes(props, [
        { proposal: "a", verified: true },
        { proposal: "b", verified: false },
      ]).winner,
    ).toBe("a");
    expect(
      countVotes(props, [
        { proposal: "a", verified: false },
        { proposal: "b", verified: false },
      ]).winner,
    ).toBe("b");
  });
  it("no votes, no winner; a vote for no proposal is not counted", () => {
    expect(countVotes(props, []).winner).toBeNull();
    expect(countVotes(props, [{ proposal: "zz", verified: true }]).winner).toBeNull();
    expect(countVotes([], []).winner).toBeNull();
  });
});

describe("the 24-lesson window", () => {
  it("the winner joins first; past 24 the oldest leaves, and says which", () => {
    const now = LESSONS.slice(0, VILLAGE_LESSONS);
    const r = nextLessons(now, LESSONS[31]!);
    expect(r.lessons).toHaveLength(VILLAGE_LESSONS);
    expect(r.lessons[0]).toEqual(LESSONS[31]);
    expect(r.left).toEqual(now[VILLAGE_LESSONS - 1]);
    expect(nextLessons([], RULES[2]!)).toEqual({ lessons: [RULES[2]], left: null });
  });
  it("the village brain compiles with 24 lessons", () => {
    const program = villageProgram(LESSONS.slice(0, VILLAGE_LESSONS));
    expect(program.rules.length).toBe(40);
  });
});

describe("the tally file", () => {
  const file = {
    week: 2917,
    label: "2026-W49",
    proposals: [{ id: "a", rule: RULES[0]!, by: "0x" + "1".repeat(40), at: 1, signature: "0xs1" }],
    votes: [{ voter: "0x" + "2".repeat(40), proposal: "a", verified: false, at: 2, signature: "0xs2" }],
  };
  it("is the same text whatever the order its fields were built in, so any recount hashes the same", () => {
    const a = tallyFile(file);
    const b = tallyFile({ votes: file.votes, proposals: file.proposals, label: file.label, week: file.week });
    expect(a).toBe(b);
    expect(JSON.parse(a).result.winner).toBe("a");
    expect(tallySha256(a)).toMatch(/^0x[0-9a-f]{64}$/);
    expect(tallySha256(a)).toBe(tallySha256(b));
  });
});

describe("what a voter signs", () => {
  it("names the act, the week and the payload's hash, in both languages, and says it costs nothing", () => {
    const m = villageMessage({ kind: "vote", week: 2917, payload: '{"proposal":"a"}', nonce: "n1", time: 1700000000 });
    expect(m).toContain("2917");
    expect(m).toContain("n1");
    expect(m).toMatch(/free|免费/);
    expect(m).toContain("投票");
  });

  it("Sprout senses the town's care today, the hour, and what is done to it now", () => {
    const none = { came: 0, fed: 0, petted: 0 };
    expect(sproutSenses(none, 2, false, null)).toEqual({
      hunger: 3,
      joy: 1,
      energy: 2,
      clean: 2,
      time: 2,
      action: 0,
      event: 0,
      owner: 0,
    });
    const busy = { came: 9, fed: 7, petted: 4 };
    expect(sproutSenses(busy, 0, true, "feed")).toMatchObject({
      hunger: 0,
      joy: 2,
      energy: 1,
      action: 1,
      event: 1,
      owner: 1,
    });
    expect(sproutSenses({ came: 1, fed: 2, petted: 1 }, 1, false, "pet")).toMatchObject({
      hunger: 2,
      joy: 1,
      action: 5,
      event: 0,
    });
    // every sense fits its field
    expect(() => encodeSenses(sproutSenses(busy, 3, true, "pet"))).not.toThrow();
  });

  it("a Beijing day turns at 16:00 UTC", () => {
    expect(villageDay(Date.UTC(2026, 11, 7, 15, 59))).toBe(villageDay(Date.UTC(2026, 11, 7, 0)));
    expect(villageDay(Date.UTC(2026, 11, 7, 16))).toBe(villageDay(Date.UTC(2026, 11, 7, 0)) + 1);
  });

  it("a care request's message says so in both languages", () => {
    expect(villageMessage({ kind: "care", week: 1, payload: "{}", nonce: "a".repeat(32), time: 1 })).toContain(
      "Care for the village pet today · 今天照顾村宠",
    );
  });
});
