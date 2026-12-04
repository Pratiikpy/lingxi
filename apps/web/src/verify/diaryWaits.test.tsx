// @vitest-environment happy-dom
/**
 * A39: a pet kept a moment ago is not indexed yet, and its published diary cannot be anchored until its hatching is. The
 * proof page waits for the indexer, saying so, and checks the diary once it has caught up; it never calls a genuine
 * diary failed because it asked too soon.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Circuit } from "@lingxi/brain";

const indexer = { hatched: false };
vi.mock("./indexer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./indexer")>()),
  fetchPetHistory: async () => ({ hatched: indexer.hatched }),
}));
vi.mock("./published", () => ({
  readPublished: async () => ({ kind: "log", log: { words: [1, 2, 3] } }),
}));

let root: ReturnType<typeof createRoot> | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  indexer.hatched = false;
  vi.useRealTimers();
});

describe("the proof page waits for the indexer before it checks a diary (A39)", () => {
  it("says it is waiting while the hatching is not indexed, then checks the diary as genuine once it is", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const { useDiaryCheck } = await import("./diaryCheck");
    // the replay anchors the diary at the pet's hatching: before the indexer has it, the diary cannot be matched
    const replay = vi.fn(async () => (indexer.hatched ? [] : null));
    const states: string[] = [];
    const circuit = {} as Circuit;
    function Probe() {
      const { diaryNow } = useDiaryCheck({ id: 7n, logHash: "0xabc" }, circuit, replay);
      if (diaryNow && states.at(-1) !== diaryNow.state) states.push(diaryNow.state);
      return null;
    }
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(Probe)));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(states, "it waits rather than check too soon").toContain("waiting");
    expect(replay, "and does not replay before the hatching is indexed").not.toHaveBeenCalled();
    indexer.hatched = true;
    await act(async () => vi.advanceTimersByTimeAsync(20_000));
    expect(states.at(-1), "then the genuine diary checks").toBe("ok");
    expect(states).not.toContain("bad");
  });
});
