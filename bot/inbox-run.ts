/**
 * The inbox's side in the bot process, run with the message queue every 30 seconds
 * (bot/broadcast-sender.ts):
 *
 * - Replies written on the dashboard ("ገቢ መልእክቶች") are sent as replies to the subscriber's
 *   message, outside the quiet hours (21:00–07:00 Addis), exactly once: each is claimed
 *   (queued → sending) before its send, as for committee messages. Blocked → "blocked" and the
 *   subscriber is set inactive; a temporary error puts it back to "queued"; any other → "failed".
 *   A claim left by a process that died mid-send becomes "failed" after ten minutes.
 * - Messages older than 90 days are deleted (with their replies), at most once an hour.
 */

import type { Api } from "grammy";
import type { PrismaClient } from "../src/generated/prisma/client";
import { inQuietHours } from "../src/lib/broadcast";
import { INBOX_RETENTION_MS } from "../src/lib/inbox";
import { classifySendError } from "./api";
import { STALE_CLAIM_MS } from "./broadcast-run";
import { log } from "./log";
import { inboxReplyHtml } from "./messages";

type ApiSignal = Parameters<Api["sendMessage"]>[3];

export interface InboxRunResult {
  quiet: boolean;
  sent: number;
  failed: number;
  blocked: number;
  released: number;
}

export interface InboxRunOptions {
  db: PrismaClient;
  api: Api;
  now?: number;
  clock?: () => number;
  stopClaiming?: AbortSignal;
  abortSends?: AbortSignal;
}

export async function runInboxReplies({ db, api, now = Date.now(), clock = Date.now, stopClaiming, abortSends }: InboxRunOptions): Promise<InboxRunResult> {
  const result: InboxRunResult = { quiet: false, sent: 0, failed: 0, blocked: 0, released: 0 };
  if (inQuietHours(now)) return { ...result, quiet: true };

  const stale = await db.inboxReply.updateMany({
    where: { status: "sending", updatedAt: { lt: new Date(now - STALE_CLAIM_MS) } },
    data: { status: "failed" },
  });
  if (stale.count > 0) log.warn(`Inbox: ${stale.count} interrupted replies marked failed (unknown whether they arrived).`);

  const queued = await db.inboxReply.findMany({
    where: { status: "queued" },
    orderBy: { id: "asc" },
    include: { message: { select: { telegramMessageId: true, subscriber: { select: { id: true, chatId: true } } } } },
  });

  // One at a time: replies are few, and the throttler paces Telegram anyway.
  for (const r of queued) {
    if (stopClaiming?.aborted || inQuietHours(clock())) break;
    const { count } = await db.inboxReply.updateMany({ where: { id: r.id, status: "queued" }, data: { status: "sending" } });
    if (count !== 1) continue; // claimed elsewhere
    const { subscriber, telegramMessageId } = r.message;
    try {
      await api.sendMessage(
        Number(subscriber.chatId),
        inboxReplyHtml(r.text),
        {
          parse_mode: "HTML",
          link_preview_options: { is_disabled: true },
          // Quote their message; still send if they deleted it.
          reply_parameters: { message_id: telegramMessageId, allow_sending_without_reply: true },
        },
        abortSends as ApiSignal,
      );
      await db.inboxReply.update({ where: { id: r.id }, data: { status: "sent", sentAt: new Date(clock()) } });
      result.sent++;
      log.info(`Inbox: reply #${r.id} sent.`);
    } catch (err) {
      const kind = classifySendError(err);
      if (kind === "unreachable") {
        await db.inboxReply.update({ where: { id: r.id }, data: { status: "blocked" } });
        await db.subscriber.update({ where: { id: subscriber.id }, data: { active: false } });
        result.blocked++;
        log.warn(`Inbox: reply #${r.id}: the subscriber blocked the bot; set inactive.`);
      } else if (kind === "temporary") {
        await db.inboxReply.update({ where: { id: r.id }, data: { status: "queued" } });
        result.released++;
        log.warn(`Inbox: reply #${r.id}: temporary failure, will retry.`, String(err));
      } else {
        await db.inboxReply.update({ where: { id: r.id }, data: { status: "failed" } });
        result.failed++;
        log.error(`Inbox: reply #${r.id}: permanent failure.`, err);
      }
    }
  }
  return result;
}

/** Delete inbox messages (and their replies) older than 90 days. Returns how many went. */
export async function purgeOldInbox(db: PrismaClient, now = Date.now()): Promise<number> {
  const { count } = await db.inboxMessage.deleteMany({ where: { createdAt: { lt: new Date(now - INBOX_RETENTION_MS) } } });
  if (count > 0) log.info(`Inbox: ${count} messages older than 90 days deleted.`);
  return count;
}
