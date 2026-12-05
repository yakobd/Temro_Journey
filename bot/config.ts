/** Bot settings from the environment. Pure, so it can be tested without a real token. */

export interface BotConfig {
  token: string;
  /** https URL of the web app, or null when the Web App buttons must be left out */
  webAppUrl: string | null;
  /** Why webAppUrl is null (logged at startup) */
  webAppSkipReason: string | null;
  /** NEXT_PUBLIC_BOT_USERNAME, the bot the web app links to (checked against the real one at startup) */
  expectedUsername: string | null;
  /** ADMIN_CHAT_IDS: chats that get run summaries and error alerts */
  adminChatIds: number[];
  /** Entries of ADMIN_CHAT_IDS that are not chat ids (logged at startup) */
  invalidAdminChatIds: string[];
}

/** "123, -1001234" → [123, -1001234]. Chat ids are integers (negative for groups). */
export function parseAdminChatIds(raw: string | undefined): { ids: number[]; invalid: string[] } {
  const ids: number[] = [];
  const invalid: string[] = [];
  for (const part of (raw ?? "").split(",").map((s) => s.trim()).filter(Boolean)) {
    if (/^-?\d{1,16}$/.test(part)) {
      const id = Number(part);
      if (!ids.includes(id)) ids.push(id);
    } else {
      invalid.push(part);
    }
  }
  return { ids, invalid };
}

export class ConfigError extends Error {}

/**
 * Guard against deploying the dev bot: in production (NODE_ENV=production)
 * the token must not belong to a bot whose username ends in "dev_bot".
 */
export function isDevBotInProduction(nodeEnv: string | undefined, username: string): boolean {
  return nodeEnv === "production" && username.toLowerCase().endsWith("dev_bot");
}

const TOKEN_RE = /^\d+:[A-Za-z0-9_-]{30,}$/;

export function readConfig(env: Record<string, string | undefined>): BotConfig {
  const token = env.TELEGRAM_BOT_TOKEN?.trim() ?? "";
  if (!token) {
    throw new ConfigError(
      "TELEGRAM_BOT_TOKEN is not set. Create a bot with @BotFather, put its token in .env (see .env.example), then run again.",
    );
  }
  if (!TOKEN_RE.test(token)) {
    throw new ConfigError("TELEGRAM_BOT_TOKEN does not look like a bot token (expected <digits>:<secret> from @BotFather).");
  }

  const expectedUsername = env.NEXT_PUBLIC_BOT_USERNAME?.trim().replace(/^@/, "") || null;
  const rawUrl = env.WEBAPP_URL?.trim() ?? "";
  const admins = parseAdminChatIds(env.ADMIN_CHAT_IDS);
  const base = { token, expectedUsername, adminChatIds: admins.ids, invalidAdminChatIds: admins.invalid };

  if (!rawUrl) return { ...base, webAppUrl: null, webAppSkipReason: "WEBAPP_URL is not set" };
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { ...base, webAppUrl: null, webAppSkipReason: `WEBAPP_URL is not a valid URL ("${rawUrl}")` };
  }
  if (url.protocol !== "https:") {
    return {
      ...base,
      webAppUrl: null,
      webAppSkipReason: `WEBAPP_URL must use https (Telegram only opens Mini Apps over https), got "${rawUrl}"`,
    };
  }
  return { ...base, webAppUrl: url.toString(), webAppSkipReason: null };
}
