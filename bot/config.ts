/** Bot settings from the environment. Pure, so it can be tested without a real token. */

export interface BotConfig {
  token: string;
  /** https URL of the web app, or null when the Web App buttons must be left out */
  webAppUrl: string | null;
  /** Why webAppUrl is null (logged at startup) */
  webAppSkipReason: string | null;
  /** NEXT_PUBLIC_BOT_USERNAME, the bot the web app links to (checked against the real one at startup) */
  expectedUsername: string | null;
}

export class ConfigError extends Error {}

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
  const base = { token, expectedUsername };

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
