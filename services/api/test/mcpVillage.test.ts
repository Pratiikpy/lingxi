/**
 * Row V: the village tools over MCP, on the real store. village_board says the week, its phase and the leading
 * proposals in words; village_week says a closed week's outcome, its tally hash and where to check it, or that none
 * has closed; careless arguments are protocol errors a client can read, never a crash; without a store, an error.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { Hono } from "hono";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { signVillage } from "@lingxi/chain";
import { cleanVillageRule, villageWeek } from "@lingxi/game";
import { RateLimiter } from "../src/limit";
import { withMcp } from "../src/mcp";
import { createVillageStore } from "../src/village";

const DAY = 86_400_000;
const BJ = 8 * 3_600_000;
const MON = Date.UTC(2026, 11, 7) - BJ;
const rule = cleanVillageRule({ when: { hunger: [3] }, then: { want: 2, mood: 3 } });
let dir: string;
afterEach(() => rmSync(dir, { recursive: true, force: true }));

async function setUp(withStore = true) {
  dir = mkdtempSync(join(tmpdir(), "mcp-village-"));
  const now = { t: MON - 3 * DAY };
  const village = createVillageStore(join(dir, "v.json"), () => now.t);
  const app = withMcp(new Hono(), {
    limiter: new RateLimiter(10_000, 60_000),
    ...(withStore ? { village } : {}),
  });
  let n = 0;
  const call = async (name: string, args: unknown = {}) => {
    const res = await app.request("/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++n, method: "tools/call", params: { name, arguments: args } }),
    });
    return (await res.json()) as {
      result?: { content: { text: string }[]; structuredContent: Record<string, unknown>; isError?: boolean };
      error?: { message: string };
    };
  };
  return { village, now, call };
}

describe("the village tools", () => {
  it("village_board: the week, its phase and the leading proposal in words", async () => {
    const { village, now, call } = await setUp();
    const k = privateKeyToAccount(generatePrivateKey());
    village.seen(k.address, "1.1.1.1");
    now.t = MON + DAY;
    const no = villageWeek(now.t).no;
    village.propose(k.address, rule, JSON.stringify(await signVillage(k, "propose", no, { rule }, now.t)));
    const r = (await call("village_board")).result!;
    expect(r.content[0]!.text).toMatch(/^Week 2026-W50 on the village green\. Proposals are open until /);
    expect(r.content[0]!.text).toContain(
      "1 proposal(s) so far; leading: 0 vote(s), 0 verified: when hunger is 3, Sprout wants to play",
    );
    expect(r.content[0]!.text).toContain("Sprout knows 0 of 24 lessons");
    expect(r.structuredContent).toMatchObject({ phase: "propose", week: no });
  });

  it("village_week: none closed yet, then a closed week's outcome, hash and where to check it", async () => {
    const { village, now, call } = await setUp();
    expect((await call("village_week")).result!.content[0]!.text).toBe("No village week has closed yet.");
    const k = privateKeyToAccount(generatePrivateKey());
    village.seen(k.address, "1.1.1.1");
    now.t = MON + DAY;
    const no = villageWeek(now.t).no;
    const id = (
      village.propose(k.address, rule, JSON.stringify(await signVillage(k, "propose", no, { rule }, now.t))) as {
        id: string;
      }
    ).id;
    now.t = MON + 5 * DAY + 3_600_000;
    village.vote(k.address, id, null, JSON.stringify(await signVillage(k, "vote", no, { proposal: id }, now.t)));
    now.t = MON + 6 * DAY + 21 * 3_600_000;
    const c = village.freeze(no);
    village.step(no, { circuitId: "512", recordTx: "0xrec", done: true });
    const r = (await call("village_week", { week: no })).result!;
    expect(r.content[0]!.text).toContain(`Week ${no}: 1 proposal(s), 1 vote(s) (0 verified) from 1 voter key(s).`);
    expect(r.content[0]!.text).toContain("Sprout learned: when hunger is 3, Sprout wants to play.");
    expect(r.content[0]!.text).toContain(`SHA-256 is ${c.sha}, recorded in VillageBook on X Layer`);
    expect(r.structuredContent).toMatchObject({
      found: true,
      circuitId: "512",
      tally: `https://lingxi.knole.me/api/village/tally/${no}`,
    });
    expect((await call("village_week", { week: 12 })).result).toMatchObject({ isError: true });
  });

  it("careless arguments are errors a client can read; with no store, an error and no crash", async () => {
    const { call } = await setUp();
    expect((await call("village_week", { week: "last" })).error?.message).toContain("week must be a whole number");
    expect((await call("village_board", { x: 1 })).error).toBeDefined();
    const bare = await setUp(false);
    expect((await bare.call("village_board")).error?.message).toBe("internal error");
  });
});
