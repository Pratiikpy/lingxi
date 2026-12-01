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
  // any drawing call is accepted; the few that return something return a shape the drawing code reads
  const ctx = new Proxy(
    {
      measureText: () => ({ width: 10 }),
      createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        width: w,
        height: h,
        data: new Uint8ClampedArray(w * h * 4),
      }),
    } as Record<string, unknown>,
    { get: (t, k: string) => (k in t ? t[k] : () => undefined), set: () => true },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ctx) as never);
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

  it("speaks Chinese", async () => {
    await draw(STARTER, agree, "zh");
    await advance(450);
    expect(mark()).toContain("X Layer 的回答一样");
    expect(host.textContent).toContain("饿了");
  });
});
