/**
 * TG1: sets up Lingxi's Telegram bot once its server is live: the webhook (with the secret the server checks), the
 * commands, the descriptions a stranger sees before tapping Start, and the profile picture. Every public word the bot
 * says about itself is here or in services/api/src/telegramBot.ts, so it is reviewed in one place.
 *
 *   pnpm exec tsx scripts/telegram-setup.mts <token file>            what would be set, nothing sent
 *   pnpm exec tsx scripts/telegram-setup.mts <token file> --apply    sets it, then reads it back
 *
 * The token is read from the file and never printed.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LINGXI_SITE } from "../packages/chain/src/site.ts";
import { readBotToken, webhookSecret } from "../services/api/src/telegramBot.ts";

export const COMMANDS = {
  en: [
    { command: "start", description: "Open the game" },
    { command: "help", description: "How reminders work" },
    { command: "stop", description: "Stop my pet's reminders" },
  ],
  zh: [
    { command: "start", description: "打开游戏" },
    { command: "help", description: "提醒怎么用" },
    { command: "stop", description: "关闭提醒" },
  ],
} as const;

/** Shown on the bot's profile and in a shared link's preview (at most 120 characters). */
export const SHORT = {
  en: "A little pet you raise and teach in your own words. Free, no wallet needed.",
  zh: "用你自己的话来养、来教的小宠物。免费，不需要钱包。",
} as const;

/** Shown in an empty chat, before Start ("What can this bot do?"; at most 512 characters). */
export const DESCRIPTION = {
  en: 'Lingxi 灵犀 is a cosy pet game. Hatch an egg, feed it, play with it, and teach it in your own words: say "cuddle me when I come home at night" and it learns the rule, and shows you why it does what it does. With every other player you also raise Sprout, the village pet, by voting each weekend on what it learns next.\n\nFree, in English and Chinese. No sign-up, no wallet needed. Tap Start, then Play.',
  zh: '灵犀是一款治愈系宠物游戏。孵一颗蛋，喂它、陪它玩，再用你自己的话教它：说一句"晚上我回家时抱抱我"，它就会学会这条规则，还会告诉你它为什么这样做。你还能和所有玩家一起养村宠小苗，每个周末投票决定它下一课学什么。\n\n免费，中英双语。不用注册，不需要钱包。点"开始"，再点"开始玩"。',
} as const;

const WEBHOOK = `${LINGXI_SITE}/api/telegram/webhook`;
const PHOTO = join(import.meta.dirname, "..", "docs", "telegram", "bot-photo.jpg");

async function main() {
  const [file, flag] = process.argv.slice(2);
  const token = readBotToken(file);
  if (!token) throw new Error("no TELEGRAM_BOT_TOKEN in the file given");
  for (const l of ["en", "zh"] as const) {
    if (SHORT[l].length > 120) throw new Error(`short description (${l}) is over 120 characters`);
    if (DESCRIPTION[l].length > 512) throw new Error(`description (${l}) is over 512 characters`);
  }
  const apply = flag === "--apply";
  const api = async (method: string, body: Record<string, unknown> | FormData) => {
    if (!apply) return console.log(`would call ${method}`, body instanceof FormData ? "(the picture)" : body);
    const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      ...(body instanceof FormData
        ? { body }
        : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
    });
    const j = (await r.json()) as { ok: boolean; description?: string; result?: unknown };
    if (!j.ok) throw new Error(`${method}: ${j.description ?? r.status}`);
    console.log(`${method}: ok`);
    return j.result;
  };

  await api("setWebhook", {
    url: WEBHOOK,
    secret_token: webhookSecret(token),
    allowed_updates: ["message"],
    drop_pending_updates: true,
  });
  await api("setMyCommands", { commands: COMMANDS.en });
  await api("setMyCommands", { commands: COMMANDS.zh, language_code: "zh" });
  await api("setMyShortDescription", { short_description: SHORT.en });
  await api("setMyShortDescription", { short_description: SHORT.zh, language_code: "zh" });
  await api("setMyDescription", { description: DESCRIPTION.en });
  await api("setMyDescription", { description: DESCRIPTION.zh, language_code: "zh" });
  const form = new FormData();
  form.append("photo", JSON.stringify({ type: "static", photo: "attach://pic" }));
  form.append("pic", new Blob([readFileSync(PHOTO)], { type: "image/jpeg" }), "bot-photo.jpg");
  await api("setMyProfilePhoto", form);

  if (apply) {
    // read back what Telegram now holds
    const info = (await api("getWebhookInfo", {})) as {
      url?: string;
      pending_update_count?: number;
      last_error_message?: string;
    };
    console.log(
      `webhook: ${info.url} (pending ${info.pending_update_count ?? 0}${info.last_error_message ? `, last error: ${info.last_error_message}` : ""})`,
    );
    console.log("short (en):", await api("getMyShortDescription", {}));
    console.log("short (zh):", await api("getMyShortDescription", { language_code: "zh" }));
  }
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, "/")}`) await main();
