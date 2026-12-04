// @vitest-environment happy-dom
/**
 * TG3: inside Telegram, reminders come from Lingxi's bot. Turning them on asks Telegram's own popup for the bot to
 * message the player, then sends the plan with Telegram's signed launch data; a refusal there is said as Telegram's,
 * and turning them off tells the server to stop. The browser's notifications are never asked for.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./apiBase", () => ({ API_BASE: "https://api.lingxi.test" }));
vi.mock("./store", () => ({ brainOf: () => null }));
vi.mock("@lingxi/game", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@lingxi/game")>()),
  upcomingNeeds: () => [{ kind: "hungry", at: Date.UTC(2026, 10, 16, 14) }],
}));

const INIT = "query_id=AAE&user=%7B%22id%22%3A4242%7D&auth_date=1795600000&hash=" + "a".repeat(64);

function telegram(allow: boolean) {
  (globalThis as { Telegram?: unknown }).Telegram = {
    WebApp: {
      initData: INIT,
      initDataUnsafe: { user: { language_code: "en" } },
      isVersionAtLeast: () => true,
      requestWriteAccess: (cb: (granted: boolean) => void) => cb(allow),
    },
  };
}

afterEach(() => {
  delete (globalThis as { Telegram?: unknown }).Telegram;
  vi.unstubAllGlobals();
  vi.resetModules();
});

const pet = { name: "Mochi" } as never;

describe("reminders inside Telegram (TG3)", () => {
  it("ask Telegram for the bot to message the player, then send the plan with the signed launch data", async () => {
    telegram(true);
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: { body: string }) => {
        calls.push({ url, body: JSON.parse(init.body) });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }),
    );
    const requestPermission = vi.fn();
    vi.stubGlobal("Notification", { requestPermission, permission: "default" });
    const { support, useReminders } = await import("./reminders");
    expect(support()).toBe("ok");
    await useReminders.getState().enable(pet, "en");
    expect(useReminders.getState()).toMatchObject({ on: true, error: null });
    expect(requestPermission, "the browser's notifications are never asked for").not.toHaveBeenCalled();
    expect(calls[0]!.url).toBe("https://api.lingxi.test/api/telegram/remind");
    expect(calls[0]!.body).toMatchObject({
      initData: INIT,
      lang: "en",
      name: "Mochi",
      reminders: [{ kind: "hungry" }],
    });
    expect(calls[0]!.body).not.toHaveProperty("subscription");

    await useReminders.getState().disable();
    expect(calls[1]!.url).toBe("https://api.lingxi.test/api/telegram/remind/stop");
    expect(calls[1]!.body).toEqual({ initData: INIT });
    expect(useReminders.getState().on).toBe(false);
  });

  it("a player who does not allow the bot is told so, and nothing is sent", async () => {
    telegram(false);
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const { useReminders } = await import("./reminders");
    await useReminders.getState().enable(pet, "en");
    expect(useReminders.getState()).toMatchObject({ on: false, error: "denied" });
    expect(fetch).not.toHaveBeenCalled();
  });
});
