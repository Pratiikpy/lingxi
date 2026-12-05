// @vitest-environment happy-dom
/**
 * Row V (BUILD-STATUS 399), the village board rendered: reading, a board that cannot be read (with a retry), the
 * on-chain copy with no server; Monday to Friday the rule builder, a look at the lesson and the proposal sent; on the
 * weekend a vote, a new voter told when its vote counts, a vote marked verified only for a pet kept on X Layer, a
 * refusal said in the player's words; Sprout's lessons and the closed weeks with their proofs. In both languages.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPet, mindBrain } from "@lingxi/game";
import { useLang } from "../i18n";
import { canvasStandIn } from "./canvasStandIn";
import type { VillageView, VillageWeek } from "../game/village";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 8, 4);
const lesson = { when: { hunger: [3] }, then: { want: 1, mood: 2 } };
const base: VillageView = {
  week: 2970,
  label: "2026-W50",
  phase: "propose",
  now: NOW,
  opened: NOW - DAY,
  votes: NOW + 3 * DAY,
  closes: NOW + 4 * DAY + 20 * 3_600_000,
  proposals: [],
  lessons: [],
  circuitId: null,
  today: { came: 0, fed: 0, petted: 0 },
  learned: false,
  me: { cared: [], seen: NOW - 5 * DAY, votesFrom: NOW - 3 * DAY, proposed: [], voted: null },
};
const village = {
  available: true,
  view: base as VillageView | null,
  history: [] as VillageWeek[] | null,
  sent: [] as unknown[],
  answer: { ok: true } as { ok: boolean; reason?: string; verified?: boolean },
};
const record = { petId: "7" as string | null };

vi.mock("../game/village", () => ({
  villageAvailable: () => village.available,
  readVillage: async () => village.view,
  readVillageHistory: async () => village.history,
  sayHello: async () => ({ ok: true }),
  proposeLesson: async (week: number, rule: unknown) => {
    village.sent.push({ propose: week, rule });
    return village.answer;
  },
  voteFor: async (week: number, proposal: string, kept?: { petId: string }) => {
    village.sent.push({ vote: week, proposal, petId: kept?.petId ?? null });
    return village.answer;
  },
}));
vi.mock("../game/chain", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../game/chain")>()),
  recordOf: () => (record.petId ? { petId: record.petId } : null),
  relaySignerFor: async () => {
    if (tg.signer === "noWallet") throw new Error("noWallet");
    return { address: `0x${"1".repeat(40)}`, signMessage: async () => "0x" };
  },
}));
const tg = { on: false, signer: "ok" as "ok" | "noWallet" };
vi.mock("../game/telegram", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../game/telegram")>()),
  inTelegram: () => tg.on,
}));
vi.mock("../game/toyLive", () => ({ askLive: async () => ({ kind: "down" }) }));
vi.mock("../game/sound", () => ({ play: () => undefined }));

const pet = createPet({
  name: "Momo",
  line: "gentle",
  now: NOW,
  tzOffsetMin: 0,
  brain: mindBrain({ line: "gentle", lessons: [] }),
});
let root: Root;
let host: HTMLElement;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => canvasStandIn()) as never);
  village.available = true;
  village.view = base;
  village.history = [];
  village.sent = [];
  village.answer = { ok: true };
  record.petId = "7";
  tg.on = false;
  tg.signer = "ok";
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  useLang.setState({ lang: "en" });
});

const settle = () => act(async () => new Promise((r) => setTimeout(r, 0)));
async function draw(lang: "en" | "zh" = "en") {
  useLang.setState({ lang });
  const { VillageBoard } = await import("./Village");
  await act(async () => root.render(createElement(VillageBoard, { pet })));
  await settle();
}
const button = (text: string) => Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes(text));
async function click(text: string) {
  const b = button(text);
  if (!b) throw new Error(`no button "${text}" in: ${host.textContent}`);
  await act(async () => b.click());
  await settle();
}

describe("the village board", () => {
  it("proposals week: builds a lesson, shows it, sends it, and says when voting opens", async () => {
    await draw();
    // B3: the week by its days, and what it is for
    expect(host.textContent).toMatch(/This week · 7 Dec to 1[23] Dec/);
    expect(host.querySelector(".village-week .eyebrow")?.getAttribute("title")).toBe("2026-W50");
    expect(host.textContent).toContain("Each week the town votes on one lesson for Sprout");
    expect(host.textContent).toContain("Proposals close in 3d 0h");
    expect(host.textContent).toContain("No proposals yet");
    expect(host.textContent).toContain("Sprout knows 0 of 24 lessons");
    await click("Propose a lesson for Sprout (2 left this week)");
    await click("Look at it");
    expect(host.textContent).toContain("Teach Sprout:");
    // P30: the lesson shows the mood it sets too, seen and read aloud, so a voter sees the whole lesson
    expect(host.querySelector(".chip.mood")?.textContent).toBeTruthy();
    expect(host.querySelector(".sr-only")?.textContent).toMatch(/then [a-z ]+, (grumpy|calm|happy|excited)\./);
    await click("Propose to the village");
    expect(village.sent).toHaveLength(1);
    expect(village.sent[0]).toMatchObject({ propose: 2970 });
    expect(host.textContent).toContain("Proposed. Voting opens on Saturday.");
  });

  it("turning a condition's last choice off keeps its row, so another can be picked in it (P32)", async () => {
    await draw();
    await click("Propose a lesson for Sprout (2 left this week)");
    const row = () => host.querySelector('.builder [role="group"]');
    expect(row()?.getAttribute("aria-label"), "the row is named for a person, not by its key (P33)").toBe("event");
    await click("toy near");
    expect(row(), "the row stays when its last choice is off").not.toBeNull();
    await click("something scary");
    await click("Look at it");
    expect(host.querySelector(".rule-preview")?.textContent).toContain("something scary");
    await click("Propose to the village");
    expect(village.sent[0]).toMatchObject({ rule: { when: { event: [3] } } });
  });

  it("in Chinese a condition row is named in Chinese (P33)", async () => {
    await draw("zh");
    await click("给小苗提一条课");
    expect(host.querySelector('.builder [role="group"]')?.getAttribute("aria-label")).toBe("事件");
  });

  it("a refusal is said in the player's words, never as a code", async () => {
    village.answer = { ok: false, reason: "duplicate" };
    await draw();
    await click("Propose a lesson");
    await click("Look at it");
    await click("Propose to the village");
    expect(host.textContent).toContain("Sprout already knows that, or someone proposed it this week");
    expect(host.textContent).not.toContain("duplicate");
  });

  it("weekend: votes, marked verified for a kept pet", async () => {
    village.view = {
      ...base,
      phase: "vote",
      proposals: [{ id: "p1", rule: lesson as never, at: NOW - DAY, votes: 3, verified: 1 }],
    };
    village.answer = { ok: true, verified: true };
    await draw();
    expect(host.textContent).toContain("Voting closes in");
    expect(host.textContent).toContain("3 votes, 1 verified");
    expect(host.querySelector<HTMLInputElement>(".village-verify input")?.checked).toBe(true);
    await click("Vote for this");
    expect(village.sent).toEqual([{ vote: 2970, proposal: "p1", petId: "7" }]);
    expect(host.textContent).toContain("Voted, marked verified as Momo's keeper.");
  });

  it("a pet not on X Layer votes unmarked, and is not offered the mark", async () => {
    record.petId = null;
    village.view = {
      ...base,
      phase: "vote",
      proposals: [{ id: "p1", rule: lesson as never, at: 0, votes: 0, verified: 0 }],
    };
    await draw();
    expect(host.querySelector(".village-verify")).toBeNull();
    await click("Vote for this");
    expect(village.sent).toEqual([{ vote: 2970, proposal: "p1", petId: null }]);
  });

  it("a new voter is told when its vote counts, and is offered no button", async () => {
    village.view = {
      ...base,
      phase: "vote",
      proposals: [{ id: "p1", rule: lesson as never, at: 0, votes: 0, verified: 0 }],
      me: { cared: [], seen: NOW - DAY, votesFrom: NOW + DAY, proposed: [], voted: null },
    };
    await draw();
    expect(button("Vote for this")).toBeUndefined();
    expect(host.textContent).toContain("Your vote counts in 1d 0h");
  });

  it("a board that cannot be read says so and tries again; the on-chain copy points to the server", async () => {
    village.view = null;
    await draw();
    expect(host.textContent).toContain("The board could not be read.");
    village.view = base;
    await click("Try again");
    expect(host.textContent).toMatch(/This week · 7 Dec/);
    act(() => root.unmount());
    root = createRoot(host);
    // the on-chain copy reads the board from the live site, read only: no proposing, no voting
    village.available = false;
    village.view = { ...base, proposals: [{ id: "p1", rule: lesson as never, at: 0, votes: 2, verified: 0 }] };
    await draw("zh");
    expect(host.textContent).toContain("这是游戏的链上副本，公告板在这里只能看");
    expect(host.textContent).toContain("2 票，其中 0 张认证");
    expect(host.textContent).toMatch(/本周 · 12月7日至12月1[23]日/);
    expect(host.textContent).toContain("每周全镇投票选一条课教小苗");
    expect(button("给小苗提一课")).toBeUndefined();
  });

  it("Sprout's lessons, its brain in the toy, and a closed week's proofs, in Chinese", async () => {
    village.view = { ...base, lessons: [lesson as never], circuitId: "512" };
    village.history = [
      {
        week: 2969,
        label: "2026-W49",
        sha: "0xab",
        winner: "p0",
        circuitId: "512",
        tapeTx: "0xtape",
        recordTx: "0xrec",
        manifest: null,
        lessons: [lesson as never],
        left: null,
        proposals: 4,
        votes: 9,
        verified: 2,
        voters: 9,
      },
    ];
    await draw("zh");
    expect(host.textContent).toContain("小苗会 1 条课（最多 24 条）");
    expect(host.textContent).toContain("9 人投了 9 票。");
    expect(host.textContent).toContain("#512 号电路");
    expect(host.querySelector(".toy")).not.toBeNull();
    const links = Array.from(host.querySelectorAll(".village-proofs a")).map((a) => a.getAttribute("href"));
    expect(links.at(-1)).toMatch(/\/api\/village\/tally\/2969$/);
  });

  it("in Telegram a vote is unmarked by default; asking for the mark with no wallet says how, and sends nothing", async () => {
    tg.on = true;
    tg.signer = "noWallet";
    village.view = {
      ...base,
      phase: "vote",
      proposals: [{ id: "p1", rule: lesson as never, at: 0, votes: 0, verified: 0 }],
    };
    await draw();
    const box = host.querySelector<HTMLInputElement>(".village-verify input")!;
    expect(box.checked).toBe(false);
    await act(async () => box.click());
    await click("Vote for this");
    expect(village.sent).toEqual([]);
    expect(host.textContent).toContain("A verified vote is signed by your wallet, which opens in a browser.");
  });

  it("a voter met past its network's three new voters today is told so, and offered no proposing", async () => {
    village.view = { ...base, me: { cared: [], capped: true, seen: null, votesFrom: null, proposed: [], voted: null } };
    await draw();
    expect(host.textContent).toContain("Too many new voters joined from your network today. Try tomorrow.");
    expect(button("Propose a lesson")).toBeUndefined();
  });

  it("after the close has finished, says Sprout has learned and a new week opens on Monday", async () => {
    village.view = { ...base, phase: "closed", learned: true };
    await draw();
    expect(host.textContent).toContain("Voting has closed and Sprout has learned this week's winner.");
  });
});
