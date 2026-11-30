// @vitest-environment happy-dom
/**
 * P12: in a friend's home with the friend away, the room says so after a short wait, and says nothing while the friend
 * is there, in one's own home, or before the live room has answered.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useLive } from "../game/live";
import { HostAway } from "./HostAway";

const FRIEND = "friendhome0001";

afterEach(() => {
  vi.useRealTimers();
  useLive.setState({ status: "off", space: null, members: {} });
});

async function shown(
  state: Partial<ReturnType<typeof useLive.getState>>,
  waitMs: number,
  visit = FRIEND,
): Promise<string> {
  history.replaceState(null, "", visit ? `/play.html?visit=${visit}` : "/play.html");
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  useLive.setState(state);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(createElement(HostAway)));
  await act(async () => void vi.advanceTimersByTime(waitMs));
  const text = host.textContent ?? "";
  act(() => root.unmount());
  host.remove();
  return text;
}

describe("a friend's home with the friend away (P12)", () => {
  it("says the friend is not home, and how they come back, once the room has had time to bring them", async () => {
    const early = await shown({ status: "on", space: `home:${FRIEND}`, members: {} }, 1_000);
    expect(early, "not before the grace").toBe("");
    const later = await shown({ status: "on", space: `home:${FRIEND}`, members: {} }, 5_000);
    expect(later).toContain("isn't home right now");
  });

  it("says nothing while the friend is there, at home, or before the live room answers", async () => {
    const member = { id: FRIEND, name: "Lulu", line: "gentle", stage: "baby", mood: 1, x: 40 };
    expect(
      await shown({ status: "on", space: `home:${FRIEND}`, members: { [FRIEND]: member } }, 6_000),
      "friend there",
    ).toBe("");
    expect(await shown({ status: "on", space: "home:myownhome0001", members: {} }, 6_000, ""), "own home").toBe("");
    expect(await shown({ status: "on", space: "room:3", members: {} }, 6_000), "a room").toBe("");
    expect(await shown({ status: "connecting", space: `home:${FRIEND}`, members: {} }, 6_000), "connecting").toBe("");
  });
});
