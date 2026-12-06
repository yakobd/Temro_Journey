/**
 * The bot process writes a heartbeat to the database every minute (bot/heartbeat.ts);
 * /api/health reports the bot down when the last one is older than three minutes, so an
 * external uptime monitor notices a stopped bot.
 */

export const HEARTBEAT_INTERVAL_MS = 60_000;
export const BOT_DOWN_AFTER_MS = 3 * 60_000;

export type BotStatus = "up" | "down";

/** `lastBeat`: when the bot last wrote its heartbeat (ms), or null if it never did. */
export function botStatus(lastBeat: number | null, now: number): BotStatus {
  if (lastBeat === null) return "down";
  return now - lastBeat <= BOT_DOWN_AFTER_MS ? "up" : "down";
}
