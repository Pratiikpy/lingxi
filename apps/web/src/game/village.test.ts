// @vitest-environment happy-dom
/**
 * Row V (BUILD-STATUS 399): the village's client. The voter key is made once and kept; the view tells the server's
 * clock and every request is signed by it, so a device whose clock is hours off still signs a request the server's
 * own check (checkVillage) takes; a vote for a kept pet carries its keeper's signature; a server that cannot be
 * reached, or that is busy, is said so.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkVillage, type SignedVillage } from "@lingxi/chain";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

vi.mock("./apiBase", () => ({ API_BASE: "https://api.test" }));

const HOUR = 3_600_000;
const SERVER_NOW = Date.UTC(2026, 11, 12, 4); // a Saturday on the server
const view = {
  week: 2970,
  label: "2026-W50",
  phase: "vote",
  now: SERVER_NOW,
  opened: 0,
  votes: 0,
  closes: 0,
  proposals: [],
  lessons: [],
  circuitId: null,
};
let sent: { url: string; body?: SignedVillage }[] = [];
let answer: (url: string) => Response;

beforeEach(() => {
  localStorage.clear();
  sent = [];
  answer = (url) =>
    new Response(
      JSON.stringify(
        url.includes("/api/village?") || url.endsWith("/api/village")
          ? view
          : { ok: true, id: "p1", gates: 27, verified: false },
      ),
    );
  // this device's clock runs five hours behind the server's
  vi.useFakeTimers({ now: SERVER_NOW - 5 * HOUR, toFake: ["Date"] });
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    sent.push({ url, body: init?.body ? (JSON.parse(init.body as string) as SignedVillage) : undefined });
    return answer(url);
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the village client", () => {
  it("makes one voter key and keeps it in the save; with none yet, reading the week makes none", async () => {
    vi.resetModules();
    const { claimTheGame } = await import("./saveRuntime");
    expect((await claimTheGame()).playing).toBe(true);
    const v = await import("./village");
    expect(await v.voterAddress()).toBeNull();
    await v.readVillage();
    expect(sent[0]!.url).toBe("https://api.test/api/village");
    expect(await v.voterAddress()).toBeNull();
    const k = await v.voterKey();
    expect(await v.voterKey()).toBe(k);
    expect(await v.voterAddress()).toBe(privateKeyToAccount(k).address);
    expect(JSON.parse(localStorage.getItem("lingxi.village.v1")!)).toEqual({ key: k });
    await v.readVillage();
    expect(sent[1]!.url).toBe(`https://api.test/api/village?voter=${privateKeyToAccount(k).address}`);
  });

  it("signs by the server's clock, so the server's own check takes it from a device five hours off", async () => {
    const v = await import("./village");
    await v.readVillage();
    await v.proposeLesson(view.week, { when: { hunger: [3] }, then: { want: 1, mood: 2 }, label: "x" } as never);
    const body = sent.at(-1)!.body!;
    expect(body.kind).toBe("propose");
    expect(JSON.parse(body.payload)).toEqual({ rule: { when: { hunger: [3] }, then: { want: 1, mood: 2 } } });
    expect(await checkVillage(body, SERVER_NOW)).toMatchObject({ ok: true, keeper: null });
  });

  it("a vote for a kept pet carries its keeper's signature, which the check names", async () => {
    const v = await import("./village");
    await v.readVillage();
    const keeper = privateKeyToAccount(generatePrivateKey());
    await v.voteFor(view.week, "p1", { petId: "7", signer: keeper });
    const body = sent.at(-1)!.body!;
    expect(JSON.parse(body.payload)).toEqual({ proposal: "p1", petId: "7" });
    expect(await checkVillage(body, SERVER_NOW)).toMatchObject({ ok: true, keeper: keeper.address });
  });

  it("says when the server cannot be reached or is busy, and reads nothing from a failed view", async () => {
    const v = await import("./village");
    answer = () => new Response("slow down", { status: 429 });
    expect(await v.voteFor(view.week, "p1")).toEqual({ ok: false, reason: "busy" });
    expect(await v.readVillage()).toBeNull();
    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("Failed to fetch")));
    expect(await v.sayHello(view.week)).toEqual({ ok: false, reason: "offline" });
    expect(await v.readVillage()).toBeNull();
    expect(await v.readVillageHistory()).toBeNull();
  });
});
