// @vitest-environment happy-dom
/**
 * Seen in the frame test (Half B batch 3): offline, the Pet page still offered to leave the pet with a friend, which
 * goes through Lingxi's server. Offline the button waits, with a short reason in the player's language; back online it
 * is offered again.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPet, mindBrain } from "@lingxi/game";
import { useLang } from "../i18n";

vi.mock("../game/sitting", async (actual) => ({
  ...(await actual<typeof import("../game/sitting")>()),
  sittingAvailable: () => true,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const AT = Date.UTC(2026, 11, 1, 9);
const pet = createPet({
  name: "Momo",
  line: "gentle",
  now: AT,
  tzOffsetMin: 0,
  brain: mindBrain({ line: "gentle", lessons: [] }),
});

const setOnline = (on: boolean) => Object.defineProperty(navigator, "onLine", { configurable: true, get: () => on });

afterEach(() => {
  setOnline(true);
  document.body.innerHTML = "";
});

async function panel(lang: "en" | "zh") {
  useLang.setState({ lang });
  const { SitPanel } = await import("./Sitting");
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(createElement(SitPanel, { pet })));
  const send = () =>
    Array.from(host.querySelectorAll("button")).find((b) => /Send to a friend|送去朋友家/.test(b.textContent ?? ""));
  return { host, root, send };
}

describe("leaving the pet with a friend while offline", () => {
  it("is not offered offline, and says it needs the internet, then comes back online", async () => {
    setOnline(false);
    const { host, root, send } = await panel("en");
    expect(send()?.disabled).toBe(true);
    expect(host.querySelector(".sit-offline")?.textContent).toMatch(/needs the internet/);
    setOnline(true);
    await act(async () => window.dispatchEvent(new Event("online")));
    expect(send()?.disabled).toBe(false);
    expect(host.querySelector(".sit-offline")).toBeNull();
    act(() => root.unmount());
  });

  it("says why in Chinese too", async () => {
    setOnline(false);
    const { host, root } = await panel("zh");
    expect(host.querySelector(".sit-offline")?.textContent).toContain("需要联网");
    act(() => root.unmount());
  });
});
