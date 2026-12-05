/**
 * HB1-2: reading a pet for agents (GET /api/v1/pets/:id, MCP read_pet) is fast and bounded. Its reads go out at once;
 * what the chain settled for good (a founder number, a keepsake made) is kept; everything that can change is read
 * every time; a slow node is said in seconds, never taken for a pet that does not exist.
 */
import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { ContractFunctionRevertedError } from "viem";
import { createPetReader } from "../src/petRead";
import { withAgentApi } from "../src/agentApi";
import { handleMcp } from "../src/mcp";
import { createAgentStore } from "../src/agents";
import { createSeasonStore } from "../src/season";
import { RateLimiter } from "../src/limit";

const REGISTRY = "0x103d7252eb6b2fec22b3f65a6bb605945f280e99";
const EGGS = "0x00000000000000000000000000000000000e6650";
const KEEPS = "0x00000000000000000000000000000000000e6651";
const uri = (name: string) =>
  `data:application/json;base64,${Buffer.from(JSON.stringify({ name, image: "data:image/svg+xml;base64,PHN2Zy8+" })).toString("base64")}`;

/** A chain whose every read takes `delay` ms; `brain` and `name` can change between reads, as on X Layer. */
function fakeChain(o: { delay?: number; hang?: boolean; down?: boolean } = {}) {
  const calls: string[] = [];
  const state = { brain: 1n, name: "Mochi", founder: 0n, made30: 0n };
  const pub = {
    readContract: async ({ functionName, args }: { functionName: string; args?: readonly unknown[] }) => {
      calls.push(functionName);
      if (o.hang) await new Promise(() => {});
      await new Promise((r) => setTimeout(r, o.delay ?? 0));
      if (o.down) throw new Error("The request took too long to respond.");
      const id = args?.[0];
      if ((functionName === "pet" || functionName === "ownerOf" || functionName === "tokenURI") && id === 404n)
        throw new ContractFunctionRevertedError({ abi: [], functionName, message: "UnknownPet()" });
      if (functionName === "pet")
        return {
          processor: "0xf70d324Da8C1C4Cb0dE3FF147E53E7E9db543c4e",
          brainId: state.brain,
          line: 1,
          brainBits: 8,
          day: 3,
          born: 1_790_000_000,
          checkedAt: 5,
          logHash: `0x${"11".repeat(32)}`,
          state: 0n,
          parentA: 0n,
          parentB: 0n,
        };
      if (functionName === "ownerOf") return "0xA551feD6f2Ab35d509A71B74D5E9F38742E0aaD8";
      if (functionName === "tokenURI") return uri(state.name);
      if (functionName === "numbersOf") return [state.founder];
      if (functionName === "made") return args![1] === 30n ? state.made30 : 0n;
      throw new Error(functionName);
    },
  };
  const deployment = { registry: REGISTRY, founderEggs: EGGS, keepsakes: KEEPS };
  return { chain: { pub: pub as never, deployment: deployment as never }, calls, state };
}

describe("reading a pet for agents is fast and bounded (HB1-2)", () => {
  it("sends every read at once: the answer takes the slowest read, not their sum", async () => {
    const { chain } = fakeChain({ delay: 200 });
    const t = performance.now();
    const r = await createPetReader(chain).read("7");
    const took = performance.now() - t;
    expect(r).toMatchObject({ ok: true, meta: { name: "Mochi" }, founder: null, keepsakes: [] });
    // pet+owner, tokenURI, numbersOf and three keepsake days, one after another, would be over a second
    expect(took).toBeLessThan(600);
  });

  it("keeps what the chain settled for good, and reads again what can change", async () => {
    const { chain, calls, state } = fakeChain();
    const reader = createPetReader(chain);
    state.founder = 12n;
    state.made30 = 3n;
    expect(await reader.read("7")).toMatchObject({ founder: 12, keepsakes: [{ day: 30, id: "3" }] });
    // the next read changes brain and name on chain: both are answered new; the settled facts are not read again
    state.brain = 9n;
    state.name = "Mochi II";
    calls.length = 0;
    const again = await reader.read("7");
    expect(again).toMatchObject({ ok: true, pet: { brainId: 9n }, meta: { name: "Mochi II" }, founder: 12 });
    expect(again.ok && again.keepsakes).toEqual([{ day: 30, id: "3" }]);
    expect(calls).not.toContain("numbersOf");
    expect(calls.filter((c) => c === "made")).toHaveLength(2);
  });

  it("does not keep a number that is not there yet: a pet crowned later is read as a founder", async () => {
    const { chain, state } = fakeChain();
    const reader = createPetReader(chain);
    expect(await reader.read("7")).toMatchObject({ founder: null });
    state.founder = 5n;
    expect(await reader.read("7")).toMatchObject({ founder: 5 });
  });

  it("answers a slow node within its deadline, as a slow node and not as an unknown pet", async () => {
    const { chain } = fakeChain({ hang: true });
    const t = performance.now();
    expect(await createPetReader(chain, { deadlineMs: 150 }).read("7")).toEqual({
      ok: false,
      reason: "chainSlow",
      retryAfter: 5,
    });
    expect(performance.now() - t).toBeLessThan(1_000);
  });

  it("a node that fails is a slow chain; only the registry's own refusal is no such pet", async () => {
    expect(await createPetReader(fakeChain({ down: true }).chain).read("7")).toMatchObject({ reason: "chainSlow" });
    expect(await createPetReader(fakeChain().chain).read("404")).toEqual({ ok: false, reason: "unknown" });
  });

  it("shares one read among requests for the same pet, and reads at most so many pets at once", async () => {
    const { chain, calls } = fakeChain({ hang: true });
    const reader = createPetReader(chain, { deadlineMs: 50, maxInFlight: 2 });
    await Promise.all([reader.read("1"), reader.read("1"), reader.read("2")]);
    expect(calls.filter((c) => c === "pet")).toHaveLength(2);
    // the two reads still hang on the node: a third pet is refused at once, a pet already out still waits its turn
    expect(reader.inFlight()).toBe(2);
    expect(await reader.read("3")).toEqual({ ok: false, reason: "busy", retryAfter: 5 });
    expect(await reader.read("1")).toMatchObject({ reason: "chainSlow" });
  });

  it("the door answers 503 with Retry-After and words; the MCP tool says it as a tool error, not as no pet", async () => {
    const { chain } = fakeChain({ down: true });
    const app = withAgentApi(new Hono(), {
      agents: createAgentStore(undefined, () => Date.UTC(2026, 11, 5)),
      seasons: createSeasonStore(undefined, () => Date.UTC(2026, 11, 5)),
      limiter: new RateLimiter(10_000, 60_000),
      chain,
    });
    const res = await app.request("/api/v1/pets/7");
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("5");
    expect(await res.json()).toMatchObject({ ok: false, reason: "chainSlow", detail: /X Layer did not answer/ });
    const r = (await handleMcp(
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "read_pet", arguments: { id: "7" } } },
      { chain },
    )) as { result: { isError: boolean; content: Array<{ text: string }>; structuredContent: object } };
    expect(r.result.isError).toBe(true);
    expect(r.result.content[0]!.text).toMatch(/X Layer did not answer in time; try again in 5 s/);
    expect(r.result.structuredContent).toMatchObject({ reason: "chainSlow", retryAfter: 5 });
  });

  it("the brain door is bounded too: a node down is 503 with Retry-After, never 404 no pet (HB1-2)", async () => {
    const { chain } = fakeChain({ down: true });
    const app = withAgentApi(new Hono(), {
      agents: createAgentStore(undefined, () => Date.UTC(2026, 11, 5)),
      seasons: createSeasonStore(undefined, () => Date.UTC(2026, 11, 5)),
      limiter: new RateLimiter(10_000, 60_000),
      chain,
    });
    const res = await app.request("/api/v1/pets/7/brain");
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("5");
    expect(await res.json()).toMatchObject({ ok: false, reason: "chainSlow" });
  });
});
