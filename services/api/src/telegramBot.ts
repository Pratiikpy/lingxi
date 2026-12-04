/**
 * TG1/TG3: Lingxi's Telegram bot. Before this, the bot was only a menu button: /start went unanswered, and a player
 * inside Telegram could not have reminders at all (the browser's notifications are blocked in Telegram's view).
 *
 * - The webhook answers /start, /help and /stop, in the player's language, with a button that opens the game. Every
 *   webhook request must carry the secret this server gave Telegram (X-Telegram-Bot-Api-Secret-Token); anything else
 *   is refused, so no one but Telegram can make the bot speak.
 * - A player inside the game asks for reminders by sending the mini app's signed launch data (initData). Its signature
 *   is checked with the bot's token (core.telegram.org/bots/webapps, "Validating data received via the Mini App"), so a
 *   reminder can only ever go to the Telegram user who asked for it, never to a chat id someone typed in.
 * - The bot's token is read from a file and never leaves this module: it is in no log, no answer and no error.
 */

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { LINGXI_SITE } from "@lingxi/chain/site";

export type Lang = "en" | "zh";

/** How long a launch's signed data is taken as fresh: a mini app left open a day is asked to reopen. */
export const INIT_DATA_TTL_S = 24 * 3600;

/** What a checked launch tells the server: who the player is in Telegram, and their language. */
export interface TelegramUser {
  id: number;
  lang: Lang;
}

/**
 * The player behind a mini app's launch data, when Telegram signed it with this bot's token and it is fresh; else null.
 * The data-check-string is every field but `hash`, as `key=value`, sorted by key, joined by line feeds; the key is
 * HMAC-SHA-256 of the token under "WebAppData"; the hash is HMAC-SHA-256 of the string under that key, in hex.
 */
export function checkInitData(initData: string, token: string, nowS: number): TelegramUser | null {
  if (typeof initData !== "string" || initData.length === 0 || initData.length > 4096) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return null;
  const fields = [...params.entries()].filter(([k]) => k !== "hash").sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const check = fields.map(([k, v]) => `${k}=${v}`).join("\n");
  const key = createHmac("sha256", "WebAppData").update(token).digest();
  const want = createHmac("sha256", key).update(check).digest();
  const got = Buffer.from(hash, "hex");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  const at = Number(params.get("auth_date"));
  if (!Number.isInteger(at) || at > nowS + 60 || nowS - at > INIT_DATA_TTL_S) return null;
  let user: { id?: unknown; language_code?: unknown };
  try {
    user = JSON.parse(params.get("user") ?? "") as typeof user;
  } catch {
    return null;
  }
  if (typeof user.id !== "number" || !Number.isSafeInteger(user.id) || user.id <= 0) return null;
  const code = typeof user.language_code === "string" ? user.language_code.toLowerCase() : "";
  return { id: user.id, lang: code.startsWith("zh") ? "zh" : "en" };
}

/** The secret Telegram sends with every webhook request: derived from the token, so nothing else needs keeping. */
export const webhookSecret = (token: string): string =>
  createHash("sha256").update(`lingxi-webhook:${token}`).digest("base64url").slice(0, 48);

const PLAY_URL = `${LINGXI_SITE}/play.html`;

const WELCOME: Record<Lang, string> = {
  en: [
    "Hi! I'm Lingxi 灵犀, a little pet you raise and teach in your own words.",
    "",
    'Hatch an egg, care for it, and tell it what to do ("cuddle me when I come home at night"): it learns the rule and shows you why it does what it does. With everyone else you raise Sprout, the village pet, by voting each weekend on its next lesson.',
    "",
    "Free, no sign-up, no wallet needed. Tap Play to start.",
  ].join("\n"),
  zh: [
    "你好！我是灵犀，一只可以用你自己的话来养、来教的小宠物。",
    "",
    '孵一颗蛋，照顾它，再告诉它该怎么做（"晚上我回家时抱抱我"）：它会学会这条规则，还会告诉你它为什么这样做。你还能和所有玩家一起养村宠小苗，每个周末投票决定它下一课学什么。',
    "",
    '免费，不用注册，不需要钱包。点"开始玩"就能开始。',
  ].join("\n"),
};

const HELP: Record<Lang, string> = {
  en: [
    "/start  open the game",
    "/stop  stop my pet's reminders",
    "",
    "Reminders: in the game, open the Pet tab and turn on reminders. I'll message you when your pet needs you, never more than once every three hours, and never at night.",
  ].join("\n"),
  zh: [
    "/start  打开游戏",
    "/stop  不再提醒我",
    "",
    '提醒：在游戏的"宠物"页打开提醒。宠物需要你时我会发消息给你，最多每三小时一次，晚上不打扰。',
  ].join("\n"),
};

const STOPPED: Record<Lang, string> = {
  en: "Reminders are off. Turn them on again in the game's Pet tab whenever you like.",
  zh: '提醒已关闭。想再打开，随时在游戏的"宠物"页打开。',
};

const PLAY: Record<Lang, string> = { en: "Play", zh: "开始玩" };

/** The button under every message: it opens the game inside Telegram. */
export const playButton = (lang: Lang) => ({
  inline_keyboard: [[{ text: PLAY[lang], web_app: { url: PLAY_URL } }]],
});

/** What the bot says to a message: the command's answer, in the sender's language; null for anything else. */
export function answerTo(text: string, lang: Lang): { text: string; play: boolean; stop: boolean } | null {
  const cmd = (text.trim().split(/\s+/)[0] ?? "").replace(/@\w+$/, "").toLowerCase();
  if (cmd === "/start") return { text: WELCOME[lang], play: true, stop: false };
  if (cmd === "/help") return { text: HELP[lang], play: true, stop: false };
  if (cmd === "/stop") return { text: STOPPED[lang], play: false, stop: true };
  return null;
}

/** A call to the Bot API: the method's result, or what went wrong (the token is never in it). */
export type BotCall = (
  method: string,
  body: Record<string, unknown>,
) => Promise<{ ok: boolean; status: number; description?: string }>;

export function botApi(token: string, fetchImpl: typeof fetch = fetch): BotCall {
  return async (method, body) => {
    try {
      const r = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; description?: string };
      return { ok: r.ok && j.ok === true, status: r.status, ...(j.description ? { description: j.description } : {}) };
    } catch (e) {
      // the network: never the token, which is in the URL only
      return { ok: false, status: 0, description: (e as Error).name };
    }
  };
}

/** A message to one Telegram user, with the Play button; `gone` when they blocked the bot or never started it. */
export async function sendTo(
  call: BotCall,
  chatId: number,
  text: string,
  lang: Lang,
): Promise<{ ok: boolean; gone: boolean }> {
  const r = await call("sendMessage", { chat_id: chatId, text, reply_markup: playButton(lang) });
  return { ok: r.ok, gone: r.status === 403 || r.status === 400 };
}

/** The bot's token, from its key file (TELEGRAM_BOT_TOKEN=...), or null when none is configured. */
export function readBotToken(file: string | undefined): string | null {
  if (!file) return null;
  try {
    const line = readFileSync(file, "utf8")
      .split(/\r?\n/)
      .find((l) => l.startsWith("TELEGRAM_BOT_TOKEN="));
    const token = line?.slice("TELEGRAM_BOT_TOKEN=".length).trim();
    return token && /^\d+:[A-Za-z0-9_-]{30,}$/.test(token) ? token : null;
  } catch {
    // no file: the bot is simply not set up on this server (its routes are not mounted)
    return null;
  }
}
