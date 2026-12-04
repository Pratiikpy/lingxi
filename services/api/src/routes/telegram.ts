/**
 * TG1/TG3: the Telegram bot's routes. The webhook Telegram calls (answers /start, /help, /stop), and a player's own
 * reminders from inside the mini app, asked for with the launch data Telegram signed (telegramBot.ts).
 */

import { timingSafeEqual } from "node:crypto";
import type { Hono } from "hono";
import { TelegramRemindBody, TelegramStopBody } from "@lingxi/api-schema";
import { RateLimiter } from "../limit";
import { clientIp } from "../clientIp";
import { telegramTarget, type Pusher } from "../push";
import { type BotCall, type Lang, answerTo, checkInitData, playButton, webhookSecret } from "../telegramBot";
import { busy } from "./play";

/** What the webhook reads of an update: a private chat's message text and its sender. */
interface Update {
  message?: {
    text?: unknown;
    chat?: { id?: unknown; type?: unknown };
    from?: { id?: unknown; language_code?: unknown; is_bot?: unknown };
  };
}

const sameSecret = (got: string | undefined, want: string): boolean => {
  if (!got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
};

export function withTelegram(
  app: Hono,
  bot: { token: string; call: BotCall },
  pusher: Pusher | null,
  opts: { now?: () => number; limiter?: RateLimiter } = {},
): Hono {
  const now = opts.now ?? Date.now;
  const limiter = opts.limiter ?? new RateLimiter(30, 3_600_000);
  const secret = webhookSecret(bot.token);

  app.post("/api/telegram/webhook", async (c) => {
    // only Telegram knows the secret this server gave it with setWebhook
    if (!sameSecret(c.req.header("x-telegram-bot-api-secret-token"), secret)) return c.json({ ok: false }, 401);
    let u: Update;
    try {
      u = (await c.req.json()) as Update;
    } catch {
      // Telegram retries a failed answer: anything unreadable is taken and dropped
      return c.json({ ok: true });
    }
    const m = u.message;
    const chatId = m?.chat?.id;
    const fromId = m?.from?.id;
    if (
      !m ||
      typeof m.text !== "string" ||
      m.chat?.type !== "private" ||
      m.from?.is_bot === true ||
      typeof chatId !== "number" ||
      typeof fromId !== "number"
    )
      return c.json({ ok: true });
    const code = typeof m.from?.language_code === "string" ? m.from.language_code.toLowerCase() : "";
    const lang: Lang = code.startsWith("zh") ? "zh" : "en";
    const a = answerTo(m.text, lang);
    if (!a) return c.json({ ok: true });
    if (a.stop) pusher?.stop(telegramTarget(fromId));
    const r = await bot.call("sendMessage", {
      chat_id: chatId,
      text: a.text,
      ...(a.play ? { reply_markup: playButton(lang) } : {}),
    });
    if (!r.ok) process.stderr.write(`telegram: an answer was not sent (${r.status} ${r.description ?? ""})\n`);
    return c.json({ ok: true });
  });

  app.post("/api/telegram/remind", async (c) => {
    if (!pusher) return c.json({ ok: false, reason: "off" }, 503);
    const ip = clientIp(c);
    if (!limiter.take(ip)) return busy(c);
    let body;
    try {
      body = TelegramRemindBody.parse(await c.req.json());
    } catch {
      return c.json({ ok: false, reason: "invalid" }, 400);
    }
    const user = checkInitData(body.initData, bot.token, Math.floor(now() / 1000));
    if (!user) return c.json({ ok: false, reason: "unsigned" }, 401);
    const { initData: _signed, ...plan } = body;
    const r = pusher.planTelegram(user.id, plan, now(), ip);
    return c.json(r, r.ok ? 200 : 400);
  });

  app.post("/api/telegram/remind/stop", async (c) => {
    let body;
    try {
      body = TelegramStopBody.parse(await c.req.json());
    } catch {
      return c.json({ ok: false, reason: "invalid" }, 400);
    }
    const user = checkInitData(body.initData, bot.token, Math.floor(now() / 1000));
    if (!user) return c.json({ ok: false, reason: "unsigned" }, 401);
    return c.json({ ok: true, stopped: pusher?.stop(telegramTarget(user.id)) ?? false });
  });

  return app;
}
