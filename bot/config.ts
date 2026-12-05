/** Bot settings from the environment. Pure, so it can be tested without a real token. */

import { parseAdminChatIds } from "../src/lib/admin-ids";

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
  /** Where /admin login links point (origin of the web app), or null when there is none */
  adminBaseUrl: string | null;
}

export { parseAdminChatIds } from "../src/lib/admin-ids";

export class ConfigError extends Error {}

/**
 * Origin for /admin login links: WEBAPP_URL's origin (plain http is fine for a
 * link, unlike a Mini App), or the local dev server outside production.
 */
export function adminBaseUrl(env: Record<string, string | undefined>): string | null {
  const raw = env.WEBAPP_URL?.trim();
  if (raw) {
    try {
      const url = new URL(raw);
      if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
    } catch {
      // fall through
    }
  }
  return env.NODE_ENV === "production" ? null : "http://localhost:3000";
}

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
  const base = {
    token,
    expectedUsername,
    adminChatIds: admins.ids,
    invalidAdminChatIds: admins.invalid,
    adminBaseUrl: adminBaseUrl(env),
  };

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
