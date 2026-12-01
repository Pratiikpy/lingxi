/**
 * Row V, from the security review: one pet verifies one vote a week however its number is written; a pet number with
 * leading zeros is refused; an IPv6 customer's /48 brings at most twelve new voter keys a day however many /64s it
 * holds; one voter key cannot fill the nonce book; a nonce is replayed only within its own key.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { addKeeper, signVillage } from "@lingxi/chain";
import { cleanVillageRule, villageWeek } from "@lingxi/game";
import { RateLimiter } from "../src/limit";
import { createVillageNonces, withVillage } from "../src/routes/village";
import { createVillageStore } from "../src/village";

const DAY = 86_400_000;
const MON = Date.UTC(2026, 11, 7) - 8 * 3_600_000;
const SAT = MON + 5 * DAY + 3_600_000;
const rule = cleanVillageRule({ when: { hunger: [3] }, then: { want: 2, mood: 3 } });
let dir: string;
let now: { t: number };
let app: Hono;
let store: ReturnType<typeof createVillageStore>;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "village-limits-"));
  now = { t: MON - 3 * DAY };
  store = createVillageStore(join(dir, "v.json"), () => now.t);
  app = withVillage(new Hono(), store, {
    now: () => now.t,
    isKeeper: async () => true,
    writes: new RateLimiter(10_000, 3_600_000),
  });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const post = (path: string, body: unknown, ip = "1.1.1.1") =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": ip },
    body: JSON.stringify(body),
  });
const week = () => villageWeek(now.t).no;

describe("the village's limits", () => {
  it("one pet verifies one vote a week, however its number is written; leading zeros are refused", async () => {
    const [a, b] = [0, 1].map(() => privateKeyToAccount(generatePrivateKey()));
    const keeper = privateKeyToAccount(generatePrivateKey());
    for (const k of [a!, b!])
      await post("/api/village/hello", await signVillage(k, "hello", week(), { hello: true }, now.t));
    now.t = MON + DAY;
    const id = (
      (await (
        await post("/api/village/propose", await signVillage(a!, "propose", week(), { rule }, now.t))
      ).json()) as { id: string }
    ).id;
    now.t = SAT;
    const vote = async (k: typeof a, petId: string) =>
      (
        await post(
          "/api/village/vote",
          await addKeeper(keeper, await signVillage(k!, "vote", week(), { proposal: id, petId }, now.t)),
        )
      ).json();
    expect(await vote(a, "7")).toEqual({ ok: true, verified: true });
    expect(await vote(b, "07")).toEqual({ ok: false, reason: "invalid" });
  });

  it("the store counts a pet once whatever the string (a guard behind the route's)", () => {
    const [a, b] = ["0x" + "a".repeat(40), "0x" + "b".repeat(40)];
    now.t = MON - 3 * DAY;
    store.seen(a, "1.1.1.1");
    store.seen(b, "1.1.1.1");
    now.t = MON + DAY;
    const id = (store.propose(a, rule, "{}") as { id: string }).id;
    now.t = SAT;
    expect(store.vote(a, id, { petId: "7", keeper: a }, "{}")).toEqual({ ok: true, verified: true });
    expect(store.vote(b, id, { petId: "0007", keeper: b }, "{}")).toEqual({ ok: false, reason: "petVoted" });
  });

  it("an IPv6 customer's /48 brings at most twelve new keys a day, across all its /64s", async () => {
    const answers: unknown[] = [];
    for (let i = 0; i < 14; i++) {
      const k = privateKeyToAccount(generatePrivateKey());
      // a different /64 for each key, all in one /48
      answers.push(
        await (
          await post(
            "/api/village/hello",
            await signVillage(k, "hello", week(), { hello: true }, now.t),
            `2001:db8:1:${i.toString(16)}::1`,
          )
        ).json(),
      );
    }
    expect(answers.filter((x) => (x as { ok: boolean }).ok)).toHaveLength(12);
    expect(answers.at(-1)).toEqual({ ok: false, reason: "newKeysToday" });
  });

  it("one key cannot fill the nonce book, and a nonce is a replay only within its own key", () => {
    const n = createVillageNonces(1_000, 3);
    expect(n.use("0xA", "n1", 100, 0)).toBe(true);
    expect(n.use("0xa", "n1", 100, 0), "the same key again: replayed").toBe(false);
    expect(n.use("0xB", "n1", 100, 0), "another key's nonce is its own").toBe(true);
    expect(n.use("0xA", "n2", 100, 0)).toBe(true);
    expect(n.use("0xA", "n3", 100, 0)).toBe(true);
    expect(n.use("0xA", "n4", 100, 0), "the key's share is used").toBe("full");
    expect(n.use("0xC", "n4", 100, 0), "another key is not held up").toBe(true);
    expect(n.use("0xA", "n5", 200, 150), "once its nonces lapse the key may send again").toBe(true);
  });

  it("the store keeps codes, never a network address", async () => {
    const { readFileSync } = await import("node:fs");
    const k = privateKeyToAccount(generatePrivateKey());
    await post("/api/village/hello", await signVillage(k, "hello", week(), { hello: true }, now.t), "203.0.113.9");
    await post(
      "/api/village/hello",
      await signVillage(privateKeyToAccount(generatePrivateKey()), "hello", week(), { hello: true }, now.t),
      "2001:db8:5:6::1",
    );
    const saved = readFileSync(join(dir, "v.json"), "utf8");
    expect(saved).not.toContain("203.0.113");
    expect(saved).not.toContain("2001:db8");
  });
});
