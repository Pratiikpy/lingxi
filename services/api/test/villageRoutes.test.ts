/**
 * Row V (BUILD-STATUS 399): the village's routes, with the real store and real signatures. Reading the week; a signed
 * proposal and vote; a verified vote whose keeper the chain confirms; and every refusal: a tampered or replayed
 * request, the wrong act, a request for another week, an address bringing too many new keys, a keeper the chain does
 * not know, a closed week. The tally file is served once the week is frozen.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { addKeeper, signVillage } from "@lingxi/chain";
import { cleanVillageRule, villageWeek } from "@lingxi/game";
import { createVillageStore } from "../src/village";
import { withVillage } from "../src/routes/village";

const DAY = 86_400_000;
const BJ = 8 * 3_600_000;
const bj = (y: number, mo: number, d: number, h = 0) => Date.UTC(y, mo - 1, d, h) - BJ;
const MON = bj(2026, 12, 7);
const SAT = MON + 5 * DAY + 3_600_000;
const lesson = (i: number) =>
  cleanVillageRule({
    when: { hunger: [i % 4], time: [(i >> 2) % 4], owner: [(i >> 4) % 2], energy: [(i >> 5) % 4] },
    then: { want: 1 + (i % 7), mood: i % 4 },
  });

let dir: string;
let now: { t: number };
let app: Hono;
let store: ReturnType<typeof createVillageStore>;
const keepers = new Set<string>();
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "village-routes-"));
  now = { t: MON - 3 * DAY };
  store = createVillageStore(join(dir, "village.json"), () => now.t);
  app = withVillage(new Hono(), store, {
    now: () => now.t,
    isKeeper: async (petId, who) => keepers.has(`${petId}|${who.toLowerCase()}`),
  });
  keepers.clear();
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const post = (path: string, body: unknown, ip = "1.1.1.1") =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": ip },
    body: JSON.stringify(body),
  });
const week = () => villageWeek(now.t).no;

describe("the village routes", () => {
  it("a key is met, proposes, waits two days, and votes; the week reads back with the count", async () => {
    const voter = privateKeyToAccount(generatePrivateKey());
    // a first signed look registers the key (the game sends one on opening the board)
    const hello = await signVillage(voter, "hello", week(), { hello: true }, now.t);
    expect(await (await post("/api/village/hello", hello)).json()).toEqual({ ok: true });
    now.t = MON + DAY;
    const p = await post(
      "/api/village/propose",
      await signVillage(voter, "propose", week(), { rule: lesson(1) }, now.t),
    );
    const pr = (await p.json()) as { ok: boolean; id: string };
    expect(pr.ok).toBe(true);
    now.t = SAT;
    const v = await post("/api/village/vote", await signVillage(voter, "vote", week(), { proposal: pr.id }, now.t));
    expect(await v.json()).toEqual({ ok: true, verified: false });
    const view = (await (await app.request("/api/village")).json()) as {
      phase: string;
      proposals: { votes: number }[];
    };
    expect(view.phase).toBe("vote");
    expect(view.proposals[0]!.votes).toBe(1);
    // the voter's own place: met three days before Monday, so voting from then plus two days; its proposal and vote
    const me = (await (await app.request(`/api/village?voter=${voter.address}`)).json()) as {
      now: number;
      votes: number;
      me: { seen: number; votesFrom: number; proposed: string[]; voted: { proposal: string; verified: boolean } };
    };
    expect(me.now).toBe(SAT);
    expect(me.votes).toBe(MON + 5 * DAY);
    expect(me.me).toEqual({
      cared: [],
      capped: false,
      seen: MON - 3 * DAY,
      votesFrom: MON - DAY,
      proposed: [pr.id],
      voted: { proposal: pr.id, verified: false },
    });
    const stranger = (await (await app.request(`/api/village?voter=0x${"9".repeat(40)}`)).json()) as { me: unknown };
    expect(stranger.me).toEqual({ cared: [], capped: false, seen: null, votesFrom: null, proposed: [], voted: null });
    expect((await app.request("/api/village?voter=bob")).status).toBe(400);
  });

  it("a verified vote: its keeper signs too, and the chain says they keep that pet", async () => {
    const voter = privateKeyToAccount(generatePrivateKey());
    const keeper = privateKeyToAccount(generatePrivateKey());
    await post("/api/village/hello", await signVillage(voter, "hello", week(), { hello: true }, now.t));
    now.t = MON + DAY;
    const id = (
      (await (
        await post("/api/village/propose", await signVillage(voter, "propose", week(), { rule: lesson(2) }, now.t))
      ).json()) as { id: string }
    ).id;
    now.t = SAT;
    const signed = await addKeeper(
      keeper,
      await signVillage(voter, "vote", week(), { proposal: id, petId: "4" }, now.t),
    );
    expect(await (await post("/api/village/vote", signed)).json()).toEqual({ ok: false, reason: "notKeeper" });
    keepers.add(`4|${keeper.address.toLowerCase()}`);
    const again = await addKeeper(
      keeper,
      await signVillage(voter, "vote", week(), { proposal: id, petId: "4" }, now.t),
    );
    expect(await (await post("/api/village/vote", again)).json()).toEqual({ ok: true, verified: true });
  });

  it("refuses a tampered request, a replayed one, the wrong act and another week", async () => {
    const voter = privateKeyToAccount(generatePrivateKey());
    now.t = MON + DAY;
    const s = await signVillage(voter, "propose", week(), { rule: lesson(3) }, now.t);
    expect(
      await (await post("/api/village/propose", { ...s, payload: JSON.stringify({ rule: lesson(4) }) })).json(),
    ).toMatchObject({
      ok: false,
      reason: "badSignature",
    });
    expect(((await (await post("/api/village/propose", s)).json()) as { ok: boolean }).ok).toBe(true);
    expect(await (await post("/api/village/propose", s)).json()).toMatchObject({ ok: false, reason: "replayed" });
    const vote = await signVillage(voter, "vote", week(), { proposal: "x" }, now.t);
    expect(await (await post("/api/village/propose", vote)).json()).toMatchObject({ ok: false, reason: "wrongAct" });
    const old = await signVillage(voter, "propose", week() - 1, { rule: lesson(5) }, now.t);
    expect(await (await post("/api/village/propose", old)).json()).toMatchObject({ ok: false, reason: "wrongWeek" });
    expect((await post("/api/village/propose", { junk: true })).status).toBe(400);
    expect((await post("/api/village/propose", "not json at all")).status).toBe(400);
  });

  it("an address bringing a fourth new key in a day is refused", async () => {
    now.t = MON + DAY;
    const r: unknown[] = [];
    for (let i = 0; i < 4; i++) {
      const k = privateKeyToAccount(generatePrivateKey());
      r.push(
        await (
          await post("/api/village/hello", await signVillage(k, "hello", week(), { hello: true }, now.t), "7.7.7.7")
        ).json(),
      );
    }
    expect(r.slice(0, 3)).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(r[3]).toEqual({ ok: false, reason: "newKeysToday" });
    // a fourth person on a shared network may still come by and feed Sprout, but not propose until a later day
    const fourth = privateKeyToAccount(generatePrivateKey());
    const care = await post(
      "/api/village/care",
      await signVillage(fourth, "care", week(), { care: "feed" }, now.t),
      "7.7.7.7",
    );
    expect(await care.json()).toMatchObject({ ok: true, today: { fed: 1 } });
    const proposal = await post(
      "/api/village/propose",
      await signVillage(fourth, "propose", week(), { rule: lesson(30) }, now.t),
      "7.7.7.7",
    );
    expect(await proposal.json()).toEqual({ ok: false, reason: "newKeysToday" });
    const mine = (await (await app.request(`/api/village?voter=${fourth.address}`)).json()) as {
      me: { capped: boolean };
    };
    expect(mine.me.capped).toBe(true);
    // the next day, with room on the address, the key is met as any key is
    now.t += DAY;
    await post("/api/village/hello", await signVillage(fourth, "hello", week(), { hello: true }, now.t), "7.7.7.7");
    const met = (await (await app.request(`/api/village?voter=${fourth.address}`)).json()) as {
      me: { capped: boolean; seen: number };
    };
    expect(met.me).toMatchObject({ capped: false, seen: now.t });
  });

  it("serves a week's tally file once it is frozen, and says when it is not", async () => {
    const voter = privateKeyToAccount(generatePrivateKey());
    await post("/api/village/hello", await signVillage(voter, "hello", week(), { hello: true }, now.t));
    now.t = MON + DAY;
    await post("/api/village/propose", await signVillage(voter, "propose", week(), { rule: lesson(6) }, now.t));
    const no = week();
    expect((await app.request(`/api/village/tally/${no}`)).status).toBe(404);
    now.t = bj(2026, 12, 13, 21);
    const c = store.freeze(no);
    const res = await app.request(`/api/village/tally/${no}`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(c.tally);
    expect((await app.request("/api/village/tally/abc")).status).toBe(400);
  });

  it("history: every closed week with its circuit, hash, records and counts", async () => {
    const voter = privateKeyToAccount(generatePrivateKey());
    await post("/api/village/hello", await signVillage(voter, "hello", week(), { hello: true }, now.t));
    now.t = MON + DAY;
    const id = (
      (await (
        await post("/api/village/propose", await signVillage(voter, "propose", week(), { rule: lesson(7) }, now.t))
      ).json()) as { id: string }
    ).id;
    now.t = SAT;
    await post("/api/village/vote", await signVillage(voter, "vote", week(), { proposal: id }, now.t));
    const no = week();
    now.t = bj(2026, 12, 13, 21);
    const c = store.freeze(no);
    store.step(no, { circuitId: "33", tapeTx: "0xtape", recordTx: "0xrecord", manifest: "abc", done: true });
    const h = (await (await app.request("/api/village/history")).json()) as { weeks: Record<string, unknown>[] };
    expect(h.weeks).toEqual([
      expect.objectContaining({
        week: no,
        label: "2026-W50",
        sha: c.sha,
        winner: id,
        circuitId: "33",
        tapeTx: "0xtape",
        recordTx: "0xrecord",
        manifest: "abc",
        proposals: 1,
        votes: 1,
        verified: 0,
        voters: 1,
      }),
    ]);
  });

  it("care: a known key comes by, feeds and pets Sprout once a day each; the town's counts follow", async () => {
    const a = privateKeyToAccount(generatePrivateKey());
    const b = privateKeyToAccount(generatePrivateKey());
    const care = async (who: typeof a, what: string) =>
      (await post("/api/village/care", await signVillage(who, "care", week(), { care: what }, now.t))).json();
    // every signed request introduces its key, so only the store itself can be asked about a key never met
    expect(store.care(`0x${"5".repeat(40)}`, "feed")).toEqual({ ok: false, reason: "unknown" });
    for (const k of [a, b])
      await post("/api/village/hello", await signVillage(k, "hello", week(), { hello: true }, now.t), "2.2.2.2");
    expect(await care(a, "visit")).toEqual({ ok: true, today: { came: 1, fed: 0, petted: 0 } });
    expect(await care(a, "feed")).toEqual({ ok: true, today: { came: 1, fed: 1, petted: 0 } });
    expect(await care(a, "feed")).toEqual({ ok: false, reason: "already" });
    expect(await care(b, "feed")).toEqual({ ok: true, today: { came: 1, fed: 2, petted: 0 } });
    // a vote signature is not a care request, and an unknown care is refused
    const vote = await signVillage(a, "vote", week(), { care: "pet" }, now.t);
    expect(await (await post("/api/village/care", vote)).json()).toMatchObject({ reason: "wrongAct" });
    expect(
      (await post("/api/village/care", await signVillage(a, "care", week(), { care: "bite" }, now.t))).status,
    ).toBe(400);
    const v = (await (await app.request(`/api/village?voter=${a.address}`)).json()) as {
      today: unknown;
      me: { cared: string[] };
    };
    expect(v.today).toEqual({ came: 1, fed: 2, petted: 0 });
    expect(v.me.cared).toEqual(["visit", "feed"]);
    // the next Beijing day starts fresh
    now.t += DAY;
    expect(await care(a, "feed")).toMatchObject({ ok: true, today: { fed: 1 } });
  });

  it("every read is open to any origin, as the on-chain copy and the landing read it from elsewhere", async () => {
    for (const path of ["/api/village", "/api/village/history", `/api/village/tally/${week()}`])
      expect(
        (await app.request(path, { headers: { origin: "https://dweb.example" } })).headers.get(
          "access-control-allow-origin",
        ),
        path,
      ).toBe("*");
  });
});

describe("a signature that does not check is 401 on every signed route (HB1-8)", () => {
  it("each village route answers a forged signature, the voter's or the keeper's, 401 badSignature and stores nothing", async () => {
    const voter = privateKeyToAccount(generatePrivateKey());
    const keeper = privateKeyToAccount(generatePrivateKey());
    now.t = SAT;
    const forge = <T extends { auth: { signature: string } }>(s: T): T => ({
      ...s,
      auth: { ...s.auth, signature: `0x${"ab".repeat(64)}1b` },
    });
    const acts = [
      ["/api/village/hello", await signVillage(voter, "hello", week(), { hello: true }, now.t)],
      ["/api/village/propose", await signVillage(voter, "propose", week(), { rule: lesson(6) }, now.t)],
      ["/api/village/vote", await signVillage(voter, "vote", week(), { proposal: "x" }, now.t)],
      ["/api/village/care", await signVillage(voter, "care", week(), { care: "feed" }, now.t)],
    ] as const;
    for (const [path, s] of acts) {
      const r = await post(path, forge(s));
      expect(r.status, path).toBe(401);
      expect(await r.json(), path).toEqual({ ok: false, reason: "badSignature" });
    }
    // a keeper's signature that does not check is the same forgery
    const kept = await addKeeper(
      keeper,
      await signVillage(voter, "vote", week(), { proposal: "x", petId: "4" }, now.t),
    );
    const badKeeper = { ...kept, keeper: { ...kept.keeper!, signature: `0x${"cd".repeat(64)}1c` } };
    expect((await post("/api/village/vote", badKeeper)).status).toBe(401);
    expect(store.view().proposals).toHaveLength(0);
    // a request sent too slowly is normal play: still 200, with its reason, for the green's own message
    const late = await signVillage(voter, "care", week(), { care: "feed" }, now.t - 3_600_000);
    const lr = await post("/api/village/care", late);
    expect([lr.status, ((await lr.json()) as { reason: string }).reason]).toEqual([200, "expired"]);
  });
});
