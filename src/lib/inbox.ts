/**
 * The optional inbox: while an owner has turned "ከተመዝጋቢዎች መልእክት ተቀበል" on, ordinary text sent
 * to the bot is saved for the committee (InboxMessage), and admins with "send messages" reply
 * from the dashboard; the bot sends each reply outside the quiet hours (src/lib/broadcast.ts).
 * Off by default: then the bot answers text with its help, as before. Rules shared by the web
 * app and the bot. Pure.
 */

import type { PrismaClient } from "../generated/prisma/client";

/** Messages are deleted this many days after they arrived (and at once by /forget). */
export const INBOX_RETENTION_DAYS = 90;
export const INBOX_RETENTION_MS = INBOX_RETENTION_DAYS * 86_400_000;

/** Longest message saved (Telegram allows 4096). */
export const MAX_INBOX_TEXT = 4000;
/** Longest reply, as for committee messages. */
export const MAX_REPLY_TEXT = 1000;
/** Messages one person can leave per day (Addis); more get a polite "tomorrow". */
export const INBOX_DAILY_LIMIT = 20;

export type InboxDecision = "save" | "too-long" | "limit" | "ignore";

/**
 * What the bot does with a private message while the inbox is on: save ordinary text; refuse
 * one that is too long or over the day's limit; leave commands and anything that is not text
 * to the usual handling (the help text).
 */
export function inboxDecision(text: string | undefined, sentToday: number): InboxDecision {
  if (typeof text !== "string" || !text.trim() || text.startsWith("/")) return "ignore";
  if ([...text].length > MAX_INBOX_TEXT) return "too-long";
  if (sentToday >= INBOX_DAILY_LIMIT) return "limit";
  return "save";
}

export const REPLY_ERRORS = {
  empty: "መልሱ ባዶ ነው።",
  tooLong: "መልሱ ከአንድ ሺህ ፊደላት መብለጥ የለበትም።",
} as const;

export function validateReplyText(raw: string): { ok: true; text: string } | { ok: false; error: string } {
  const text = raw.trim();
  if (!text) return { ok: false, error: REPLY_ERRORS.empty };
  if ([...text].length > MAX_REPLY_TEXT) return { ok: false, error: REPLY_ERRORS.tooLong };
  return { ok: true, text };
}

export const REPLY_STATUS_LABELS: Record<string, string> = {
  queued: "በመጠባበቅ ላይ",
  sending: "በመላክ ላይ",
  sent: "ደርሷል",
  failed: "አልተሳካም",
  blocked: "መልእክቶቻችንን አግደዋል",
};

/** Whether the inbox is on (the settings row; off when it was never saved). */
export async function inboxEnabled(db: Pick<PrismaClient, "appSetting">): Promise<boolean> {
  const row = await db.appSetting.findUnique({ where: { id: 1 }, select: { inboxEnabled: true } });
  return row?.inboxEnabled ?? false;
}
