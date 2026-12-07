// @vitest-environment happy-dom
/**
 * Row T, the circuit toy (BUILD-STATUS 398), rendered: a flip asks X Layer once, its answer is marked honestly (agrees,
 * slow, no answer with a retry, through Lingxi's server), a brain that is not on X Layer is said to be so and is never
 * asked, a disagreement is reported, and offline nothing is asked. In both languages.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPet, mindBrain } from "@lingxi/game";
import { useLang } from "../i18n";
import type { ToyTarget } from "../game/toyChain";
import type { LiveAnswer } from "../game/toyLive";
import { CircuitToy } from "./CircuitToy";
import { canvasStandIn } from "./canvasStandIn";

const AT = Date.UTC(2026, 11, 1, 9);
const brain = mindBrain({ line: "gentle", lessons: [] });
const pet = createPet({ name: "Momo", line: "gentle", now: AT, tzOffsetMin: 0, brain });
const STARTER: ToyTarget = { kind: "starter", line: "gentle", circuitId: 1n };

/** The page's own answer for a word, as the toy computes it, so a fake X Layer can agree or not. */
function truth(word: number) {
  const st = Uint8Array.from(pet.brain);
  const out = brain.fast.step(st, word);
  return { out, state: Array.from(st).reduce((v, b, i) => v + (b ? 2 ** i : 0), 0) };
}

let root: Root;
let host: HTMLElement;
const asked: number[] = [];

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  // the page has no canvas: the pet and the gates draw into a stand-in
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => canvasStandIn()) as never);
  vi.useFakeTimers();
  asked.length = 0;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  useLang.setState({ lang: "en" });
});

async function draw(target: ToyTarget, ask: (w: number) => Promise<LiveAnswer>, lang: "en" | "zh" = "en") {
  useLang.setState({ lang });
  await act(async () =>
    root.render(
      createElement(CircuitToy, {
        pet,
        brain,
        target,
        hour: 9,
        reduceMotion: true,
        ask: (_t, s) => {
          asked.push(s.word);
          return ask(s.word);
        },
      }),
    ),
  );
}
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const mark = () => host.querySelector(".toy-chain")?.textContent ?? "";
const flip = (n: number) =>
  act(() => (host.querySelectorAll<HTMLButtonElement>(".toy-switch")[n] as HTMLButtonElement).click());
const agree = (w: number) =>
  Promise.resolve({ ...truth(w), block: 77_000_001n, viaServer: false, processor: "0xf70d" });

describe("the circuit toy", () => {
  it("asks X Layer once after a run of flips, and marks its agreement with the block", async () => {
    await draw(STARTER, agree);
    await advance(450);
    expect(asked).toHaveLength(1);
    expect(mark()).toContain("X Layer agrees: its egg's brain, block 77,000,001");
    flip(0);
    flip(1);
    flip(2);
    await advance(450);
    expect(asked, "three quick flips ask once more").toHaveLength(2);
    expect(host.querySelectorAll('[aria-pressed="true"]')).toHaveLength(4);
  });

  it("says X Layer is slow after a while, and keeps asking", async () => {
    await draw(STARTER, () => new Promise(() => undefined));
    await advance(450);
    expect(mark()).toContain("Asking X Layer about its egg's brain");
    await advance(6_000);
    expect(mark()).toContain("X Layer is slow; still asking");
  });

  it("holds the room for the longest answer while X Layer is still being asked (T16-2)", async () => {
    await draw(STARTER, () => new Promise(() => undefined));
    await advance(450);
    const slot = host.querySelector(".toy-chain-slot");
    expect(slot?.querySelector(".toy-chain")?.textContent).toContain("Asking X Layer about its egg's brain");
    const unseen = Array.from(slot?.querySelectorAll<HTMLElement>(".toy-chain-sizer") ?? []);
    expect(unseen.every((p) => p.getAttribute("aria-hidden") === "true")).toBe(true);
    const texts = unseen.map((p) => p.textContent ?? "");
    expect(texts.some((t) => t.includes("answered differently for its egg's brain at block 999,999,999"))).toBe(true);
    expect(texts.some((t) => t.includes("through Lingxi's server"))).toBe(true);
    expect(texts.some((t) => t.includes("did not answer"))).toBe(true);
  });

  it("when nothing answers, says the answer shown is the browser's, and asks again on a tap", async () => {
    await draw(STARTER, () => Promise.reject(new Error("down")));
    await advance(450);
    expect(mark()).toContain("X Layer did not answer");
    act(() => host.querySelector<HTMLButtonElement>(".toy-chain button")!.click());
    await advance(450);
    expect(asked).toHaveLength(2);
  });

  it("says when the answer came through Lingxi's server", async () => {
    await draw(STARTER, (w) => agree(w).then((a) => ({ ...a, viaServer: true })));
    await advance(450);
    expect(mark()).toContain("through Lingxi's server");
  });

  it("a brain only in the browser, or saved before it learned, is never asked and says why", async () => {
    await draw({ kind: "browser-only" }, agree);
    await advance(450);
    expect(asked).toHaveLength(0);
    expect(mark()).toContain("lives in your browser for now");
    await draw({ kind: "stale", petId: 7n }, agree);
    await advance(450);
    expect(asked).toHaveLength(0);
    expect(mark()).toContain("pet #7");
  });

  it("a disagreement is shown plainly and reported as an error", async () => {
    const reported = vi.fn();
    (globalThis as { reportError?: (e: unknown) => void }).reportError = reported;
    await draw(STARTER, (w) => agree(w).then((a) => ({ ...a, out: a.out ^ 1 })));
    await advance(450);
    expect(mark()).toContain("X Layer answered differently");
    expect(reported).toHaveBeenCalledTimes(1);
  });

  it("offline, nothing is asked and it says so", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await draw(STARTER, agree);
    await advance(450);
    expect(asked).toHaveLength(0);
    expect(mark()).toContain("You are offline");
  });

  it("Starving and Exhausted change what a hatched pet does: it eats, then it sleeps (N4)", async () => {
    await draw(STARTER, agree);
    await advance(450);
    expect(host.textContent).not.toMatch(/would eat|would sleep/);
    flip(0);
    await advance(450);
    expect(host.textContent, "starving: it eats").toMatch(/would eat/);
    flip(0);
    flip(1);
    await advance(450);
    expect(host.textContent, "exhausted: it sleeps").toMatch(/would sleep/);
  });

  it("speaks Chinese", async () => {
    await draw(STARTER, agree, "zh");
    await advance(450);
    expect(mark()).toContain("X Layer 的回答一样");
    expect(host.textContent).toContain("饿坏了");
  });
});
