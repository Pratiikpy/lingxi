// @vitest-environment happy-dom
/**
 * Row M, the miner's lamp in the Pet tab, rendered: a wallet that has mined sees its FAB, its glow and how far the next
 * glow is, takes the lamp in one tap and puts it on its pet; a wallet that has not is told how it is earned and offered
 * nothing; an index still reading says so; a server that cannot be read says so and keeps the last reading. The glow
 * follows the reading. In both languages.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FAB_UNIT, createPet, mindBrain } from "@lingxi/game";

const MINER = "0x" + "a".repeat(40);
const AT = Date.UTC(2026, 11, 2, 9);
vi.mock("../game/gameClock", () => ({ now: () => AT }));
const server = { answer: null as unknown, fails: false };

const pet = createPet({
  name: "Momo",
  line: "gentle",
  now: AT,
  tzOffsetMin: 0,
  brain: mindBrain({ line: "gentle", lessons: [] }),
});
let root: Root;
let host: HTMLElement;

const answer = (claimed: bigint, level: number, more: Record<string, unknown> = {}) => ({
  ok: true,
  wallet: MINER,
  claimed: claimed.toString(),
  fab: (claimed / FAB_UNIT).toString(),
  level,
  claims: 3,
  // two claims in one transaction (claimMany), then another
  last: [
    { tx: "0x" + "1".repeat(64), block: 77_300_000, amount: "100" },
    { tx: "0x" + "1".repeat(64), block: 77_300_000, amount: "50" },
    { tx: "0x" + "2".repeat(64), block: 77_200_000, amount: "70" },
  ],
  contract: "0x4F6A2312D80753BdAFd35DDB1Bf4BB14C43F8265",
  readTo: 77_397_597,
  caughtUp: true,
  ...more,
});

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  vi.resetModules();
  const { claimTheGame } = await import("../game/saveRuntime");
  await claimTheGame();
  server.fails = false;
  vi.stubGlobal("fetch", async () => {
    if (server.fails) throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(server.answer));
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

// modules are loaded afresh for each test (the saved reading is read on load), so the language and the art are taken
// from the same loading as the panel
async function draw(lang: "en" | "zh" = "en") {
  const { useLang } = await import("../i18n");
  useLang.setState({ lang });
  const { MinerLampPanel } = await import("./MinerLamp");
  await act(async () => root.render(createElement(MinerLampPanel, { pet, wallet: MINER })));
  await act(async () => new Promise((r) => setTimeout(r, 0)));
}
const button = (text: string) => Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes(text));

describe("the miner's lamp in the Pet tab", () => {
  it("a miner sees its FAB and glow, takes the lamp, puts it on, and the lamp is drawn at its level", async () => {
    server.answer = answer(250n * FAB_UNIT, 3);
    await draw();
    expect(host.textContent).toContain("250 FAB mined: bright, with rays");
    expect(host.textContent).toContain("1,750 FAB more brightens it (lines at 10, 200, 2,000 FAB)");
    expect(host.textContent).toContain("up to block 77,397,597");
    expect(host.querySelector(".miner-lamp-source a")?.getAttribute("href")).toContain("oklink.com/xlayer/tx/0x111");
    expect(host.querySelectorAll(".miner-lamp-source a"), "one link a transaction").toHaveLength(2);
    await act(async () => button("Take the lamp")!.click());
    const { useWorld } = await import("../game/world");
    expect(useWorld.getState().world.wardrobe?.owned).toContain("lamp");
    await act(async () => button("Put it on Momo")!.click());
    expect(host.textContent).toContain("Momo is wearing it.");
    const { wearableOf } = await import("@lingxi/art");
    expect(wearableOf("lamp")!.rows.length, "drawn with its rays").toBe(9);
  });

  it("a wallet that has not mined is told how the lamp is earned and offered nothing", async () => {
    server.answer = answer(0n, 0, { claims: 0, last: [] });
    await draw("zh");
    expect(host.textContent).toContain("这个钱包还没有挖到 FAB");
    expect(button("领取矿工灯")).toBeUndefined();
  });

  it("an index still reading says so; a server that cannot be read says so and keeps the last reading", async () => {
    server.answer = answer(12n * FAB_UNIT, 2, { caughtUp: false, readTo: 75_000_000 });
    await draw();
    expect(host.textContent).toContain("Lingxi is still reading X Layer (block 75,000,000)");
    act(() => root.unmount());
    root = createRoot(host);
    server.fails = true;
    await draw();
    expect(host.textContent).toContain("12 FAB mined: a steady glow");
    expect(host.textContent).toContain("this is the last reading");
  });

  it("a reading of the wrong shape, from the server or a damaged save, is never drawn and never breaks the tab", async () => {
    localStorage.setItem("lingxi.lamp.v1", JSON.stringify({ wallet: MINER, level: 7, claimed: "lots", at: AT }));
    server.answer = { ...answer(250n * FAB_UNIT, 3), claimed: "250 FAB", contract: "0x" + "c".repeat(40) };
    await draw();
    expect(host.textContent).toContain("The mining could not be read just now.");
    expect(host.textContent).not.toContain("FAB mined");
    const { soundReading } = await import("../game/lamp");
    expect(soundReading(answer(10n * FAB_UNIT, 2))).not.toBeNull();
    expect(soundReading({ ...answer(1n, 1), last: [{ tx: "../x", block: 1, amount: "1" }] })?.last).toEqual([]);
    expect(soundReading({ ...answer(1n, 9) })).toBeNull();
  });
});
