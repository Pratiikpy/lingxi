// @vitest-environment happy-dom
/**
 * Row V on the proof page: a week recorded in VillageBook is checked in the browser (its tally file against the hash
 * on chain, every signature, the count) and its circuit's netlist against the brain the lessons make; a circuit that is
 * not that brain is said so; a page that cannot read X Layer says so; no VillageBook, said so. In both languages.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bytesToHex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { compileProgram, netlistBytes } from "@lingxi/brain";
import { signVillage } from "@lingxi/chain";
import { cleanVillageRule, tallyFile, tallySha256, villageProgram } from "@lingxi/game";

const WEEK = 2970;
const rule = cleanVillageRule({ when: { hunger: [3] }, then: { want: 2, mood: 3 } });
const chain = {
  book: "0x00000000000000000000000000000000000000b0" as string | undefined,
  netlist: "0x",
  tally: "",
  fail: false,
};

vi.mock("../game/network", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../game/network")>()),
  get deployment() {
    return chain.book ? { villageBook: chain.book } : {};
  },
  publicClient: {
    readContract: async (q: { functionName: string }) => {
      if (chain.fail) throw new Error("HTTP request failed.");
      if (q.functionName === "count") return 1n;
      if (q.functionName === "weekAt")
        return {
          week: BigInt(WEEK),
          recordedAt: 0n,
          processor: "0x00000000000000000000000000000000000000c1",
          circuitId: 5n,
          tally: tallySha256(chain.tally),
        };
      if (q.functionName === "netlist") return chain.netlist;
      throw new Error(q.functionName);
    },
  },
}));

let root: Root;
let host: HTMLElement;

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const voter = privateKeyToAccount(generatePrivateKey());
  const at = Date.UTC(2026, 11, 8);
  const p = await signVillage(voter, "propose", WEEK, { rule }, at);
  const v = await signVillage(voter, "vote", WEEK, { proposal: "p1" }, at + 5 * 86_400_000);
  chain.tally = tallyFile({
    week: WEEK,
    label: "2026-W50",
    proposals: [{ id: "p1", rule, by: voter.address.toLowerCase(), at, signature: JSON.stringify(p) }],
    votes: [
      {
        voter: voter.address.toLowerCase(),
        proposal: "p1",
        verified: false,
        at: at + 5 * 86_400_000,
        signature: JSON.stringify(v),
      },
    ],
  });
  chain.netlist = bytesToHex(netlistBytes(compileProgram(villageProgram([rule]))));
  chain.book = "0x00000000000000000000000000000000000000b0";
  chain.fail = false;
  vi.stubGlobal("fetch", async () => new Response(chain.tally));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function draw(lang: "en" | "zh") {
  const { VillagePanel } = await import("./VillagePanel");
  await act(async () => root.render(createElement(VillagePanel, { lang })));
}
async function check() {
  const b = host.querySelector<HTMLButtonElement>(".v-run");
  await act(async () => b!.click());
  for (let i = 0; i < 20 && !host.querySelector(".v-village, .v-err"); i++)
    await act(async () => new Promise((r) => setTimeout(r, 50)));
}

describe("the village pet's weeks on the proof page", () => {
  it("a true week checks: its tally and its circuit", async () => {
    await draw("en");
    await check();
    expect(host.textContent).toContain("2026-W50: 1 proposals, 1 votes (0 verified)");
    expect(host.textContent).toContain("Learned: starving, then play.");
    expect(host.querySelector(".v-ok")?.textContent).toBe("tally checks · circuit #5 is this brain");
  });

  it("a circuit that is not the brain those lessons make is said so, in Chinese too", async () => {
    chain.netlist = bytesToHex(netlistBytes(compileProgram(villageProgram([]))));
    await draw("zh");
    await check();
    expect(host.querySelector(".v-bad")?.textContent).toContain("#5 号电路不是这个大脑");
  });

  it("says when X Layer cannot be read, and when there is no VillageBook", async () => {
    chain.fail = true;
    await draw("en");
    await check();
    expect(host.textContent).toContain("X Layer or the tally files could not be read.");
    act(() => root.unmount());
    root = createRoot(host);
    chain.book = undefined;
    await draw("en");
    expect(host.textContent).toContain("VillageBook is not deployed on this network yet.");
  });
});
