/**
 * TG1/TG3: Lingxi's Telegram bot. The webhook answers /start, /help and /stop only for Telegram (its secret header);
 * reminders from inside the mini app go only to the player Telegram's signature names, by the same scheduler and the
 * same rules as web push (quiet hours, one every three hours), and stop when the player says /stop or blocks the bot.
 */
import { createHmac } from "node:crypto";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { createPusher, telegramTarget } from "../src/push";
import { withPush } from "../src/routes/play";
import { withTelegram } from "../src/routes/telegram";
import { type BotCall, answerTo, checkInitData, webhookSecret } from "../src/telegramBot";

const TOKEN = "1234567890:AAH-test-token-for-the-suite-only_abcdef";
const H = 3_600_000;
const NOON_UTC = Date.UTC(2026, 10, 16, 12);
const NOW_S = Math.floor(NOON_UTC / 1000);

/** Launch data signed as Telegram signs it, for a user, at a time, with a token. */
function signed(user: Record<string, unknown>, authDate = NOW_S, token = TOKEN, extra: Record<string, string> = {}) {
  const fields: Record<string, string> = {
    auth_date: String(authDate),
    query_id: "AAE-test",
    user: JSON.stringify(user),
    ...extra,
  };
  const check = Object.keys(fields)
    .sort()
    .map((k) => `${k}=${fields[k]}`)
    .join("\n");
  const key = createHmac("sha256", "WebAppData").update(token).digest();
  const hash = createHmac("sha256", key).update(check).digest("hex");
  return new URLSearchParams({ ...fields, hash }).toString();
}

function setup() {
  const calls: Array<{ method: string; body: Record<string, unknown> }> = [];
  const blocked = new Set<number>();
  const call: BotCall = async (method, body) => {
    calls.push({ method, body });
    return { ok: true, status: 200 };
  };
  const toTelegram: Array<{ userId: number; text: string; lang: string }> = [];
  const pusher = createPusher({
    publicKey: "pk",
    privateKey: "sk",
    subject: "https://lingxi.test",
    send: async () => ({ gone: false }),
    telegram: async (userId, text, lang) => {
      toTelegram.push({ userId, text, lang });
      return { gone: blocked.has(userId) };
    },
  });
  const app = new Hono();
  withPush(app, pusher);
  withTelegram(app, { token: TOKEN, call }, pusher, { now: () => NOON_UTC });
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    app.request(path, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  const hook = (update: unknown, secret = webhookSecret(TOKEN)) =>
    post("/api/telegram/webhook", update, { "x-telegram-bot-api-secret-token": secret });
  return { calls, blocked, toTelegram, pusher, post, hook };
}

const message = (text: string, over: Record<string, unknown> = {}) => ({
  update_id: 1,
  message: {
    message_id: 1,
    text,
    chat: { id: 4242, type: "private" },
    from: { id: 4242, is_bot: false, language_code: "en" },
    ...over,
  },
});

describe("the mini app's launch data (TG3)", () => {
  it("names the player only when Telegram signed it with this bot's token and it is fresh", () => {
    const data = signed({ id: 4242, language_code: "zh-hans" });
    expect(checkInitData(data, TOKEN, NOW_S)).toEqual({ id: 4242, lang: "zh" });
    expect(checkInitData(signed({ id: 7, language_code: "en" }), TOKEN, NOW_S)).toEqual({ id: 7, lang: "en" });
    // the newer Ed25519 signature field is part of the checked string like any other field
    expect(checkInitData(signed({ id: 7 }, NOW_S, TOKEN, { signature: "abc_-" }), TOKEN, NOW_S)).toEqual({
      id: 7,
      lang: "en",
    });
    // another bot's token, a changed user, a missing or malformed hash
    expect(
      checkInitData(signed({ id: 4242 }, NOW_S, "999:other-token-xxxxxxxxxxxxxxxxxxxxxxxxxx"), TOKEN, NOW_S),
    ).toBeNull();
    expect(checkInitData(data.replace("4242", "4243"), TOKEN, NOW_S)).toBeNull();
    expect(checkInitData(data.replace(/&?hash=[0-9a-f]+/, ""), TOKEN, NOW_S)).toBeNull();
    expect(checkInitData(data.replace(/hash=[0-9a-f]+/, "hash=zz"), TOKEN, NOW_S)).toBeNull();
    // too old, from the future, or naming no real user
    expect(checkInitData(signed({ id: 4242 }, NOW_S - 25 * 3600), TOKEN, NOW_S)).toBeNull();
    expect(checkInitData(signed({ id: 4242 }, NOW_S + 600), TOKEN, NOW_S)).toBeNull();
    expect(checkInitData(signed({ id: "4242" }), TOKEN, NOW_S)).toBeNull();
    expect(checkInitData(signed({ id: -1 }), TOKEN, NOW_S)).toBeNull();
    expect(checkInitData("", TOKEN, NOW_S)).toBeNull();
  });
});

describe("the bot's webhook (TG1)", () => {
  it("answers /start in the player's language with a button that opens the game, and only for Telegram", async () => {
    const s = setup();
    expect((await s.hook(message("/start"), "not-the-secret")).status).toBe(401);
    expect((await s.post("/api/telegram/webhook", message("/start"))).status).toBe(401);
    expect(s.calls).toHaveLength(0);

    expect((await s.hook(message("/start"))).status).toBe(200);
    const sent = s.calls.at(-1)!;
    expect(sent.method).toBe("sendMessage");
    expect(sent.body.chat_id).toBe(4242);
    expect(String(sent.body.text)).toMatch(/^Hi! I'm Lingxi/);
    expect(sent.body.reply_markup).toEqual({
      inline_keyboard: [[{ text: "Play", web_app: { url: expect.stringMatching(/\/play\.html$/) } }]],
    });

    // Chinese for a Chinese Telegram, a start link's parameter, and the bot's name after the command
    await s.hook(message("/start remind", { from: { id: 4242, language_code: "zh-hans" } }));
    expect(String(s.calls.at(-1)!.body.text)).toMatch(/^你好！我是灵犀/);
    expect(s.calls.at(-1)!.body.reply_markup).toMatchObject({ inline_keyboard: [[{ text: "开始玩" }]] });
    await s.hook(message("/help@LingxiPetBot"));
    expect(String(s.calls.at(-1)!.body.text)).toMatch(/\/stop/);
  });

  it("says nothing to other messages, groups, bots or anything it cannot read", async () => {
    const s = setup();
    await s.hook(message("hello"));
    await s.hook(message("/start", { chat: { id: -100, type: "group" } }));
    await s.hook(message("/start", { from: { id: 9, is_bot: true } }));
    await s.hook({ update_id: 2, edited_message: {} });
    expect(s.calls).toHaveLength(0);
    expect(answerTo("/startle", "en")).toBeNull();
  });
});

describe("reminders by the bot (TG3)", () => {
  const plan = (initData: string) => ({
    initData,
    lang: "en" as const,
    name: "Mochi",
    tz: 0,
    reminders: [{ kind: "hungry" as const, at: NOON_UTC + H }],
  });

  it("are kept only for the player Telegram signed for, sent by the bot when due, and stopped by /stop", async () => {
    const s = setup();
    expect((await s.post("/api/telegram/remind", plan("user=%7B%22id%22%3A4242%7D&hash=00"))).status).toBe(401);
    expect(s.pusher.size()).toBe(0);
    const r = await s.post("/api/telegram/remind", plan(signed({ id: 4242 })));
    expect(r.status).toBe(200);
    expect(s.pusher.size()).toBe(1);

    expect(await s.pusher.tick(NOON_UTC + 30 * 60_000)).toBe(0);
    expect(await s.pusher.tick(NOON_UTC + H + 60_000)).toBe(1);
    expect(s.toTelegram).toEqual([
      { userId: 4242, text: expect.stringMatching(/^Mochi is getting hungry\n/), lang: "en" },
    ]);

    // planned again, then stopped by the player's /stop in the bot's chat
    await s.post("/api/telegram/remind", plan(signed({ id: 4242 })));
    await s.post("/api/telegram/remind", {
      ...plan(signed({ id: 4242 })),
      reminders: [{ kind: "bored", at: NOON_UTC + 5 * H }],
    });
    expect(s.pusher.size()).toBe(1);
    await s.hook(message("/stop"));
    expect(s.pusher.size()).toBe(0);
    expect(String(s.calls.at(-1)!.body.text)).toMatch(/Reminders are off/);
  });

  it("can be stopped from the game, and are dropped when the player has blocked the bot", async () => {
    const s = setup();
    await s.post("/api/telegram/remind", plan(signed({ id: 77 })));
    const stop = await s.post("/api/telegram/remind/stop", { initData: signed({ id: 77 }) });
    expect(await stop.json()).toEqual({ ok: true, stopped: true });
    expect(s.pusher.size()).toBe(0);

    s.blocked.add(78);
    await s.post("/api/telegram/remind", {
      ...plan(signed({ id: 78 })),
      reminders: [
        { kind: "hungry", at: NOON_UTC + H },
        { kind: "bored", at: NOON_UTC + 6 * H },
      ],
    });
    await s.pusher.tick(NOON_UTC + H + 60_000);
    expect(s.pusher.size(), "a player who blocked the bot is not messaged again").toBe(0);
  });

  it("cannot be aimed at a Telegram user through the web push route", async () => {
    const s = setup();
    const r = await s.post("/api/push/plan", {
      subscription: { endpoint: telegramTarget(4242), keys: { p256dh: "x".repeat(20), auth: "y".repeat(10) } },
      lang: "en",
      name: "Mochi",
      tz: 0,
      reminders: [{ kind: "hungry", at: NOON_UTC + H }],
    });
    expect(r.status).toBe(400);
    expect(s.pusher.size()).toBe(0);
  });
});
