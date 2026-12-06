/**
 * Sending the committee's messages (broadcasts). The admin page only queues them; this run, in
 * the bot process every 30 seconds (bot/broadcast-sender.ts), sends them.
 *
 * - Quiet hours: nothing is claimed between 21:00 and 07:00 Addis time. A message queued in the
 *   evening waits until 07:00; one still sending at 21:00 stops and goes on at 07:00.
 * - Starting a message fixes its audience: the status goes queued → sending (from then on it can
 *   no longer be cancelled) and one pending BroadcastDelivery row is created per recipient, in
 *   one transaction.
 * - Exactly once per person, as for reminders: a delivery is claimed (pending → sending) before
 *   its send, and only the run that claimed it sends. Sent → "sent". Blocked the bot → "blocked"
 *   and the subscriber is set inactive. A temporary error (network, rate limit, shutdown) puts
 *   the claim back to "pending", so the next run tries again. Any other error → "failed".
 * - When no delivery is waiting any more, the message is "done" and the summary recipients get
 *   one line about it.
 */

import type { Api } from "grammy";
import type { PrismaClient } from "../src/generated/prisma/client";
import {
  audienceFromColumns,
  audienceWhere,
  broadcastButton,
  broadcastHtml,
  countDeliveries,
  inQuietHours,
  type ButtonChoice,
  type DeliveryCounts,
} from "../src/lib/broadcast";
import { classifySendError } from "./api";
import { toInlineKeyboard } from "./keyboard";
import { log } from "./log";

type ApiSignal = Parameters<Api["sendMessage"]>[3];

const SEND_CONCURRENCY = 10;
/** A claim this old was left by a process that died mid-send: we cannot know if it arrived. */
export const STALE_CLAIM_MS = 10 * 60_000;

export interface FinishedBroadcast {
  id: number;
  audience: string;
  audienceEventShortTitle: string | null;
  counts: DeliveryCounts;
}

export interface BroadcastRunResult {
  /** True when the run did nothing because of the quiet hours */
  quiet: boolean;
  started: number[];
  sent: number;
  failed: number;
  blocked: number;
  /** Put back for the next run (temporary errors, shutdown, quiet hours reached) */
  released: number;
  finished: FinishedBroadcast[];
}

export interface BroadcastRunOptions {
  db: PrismaClient;
  api: Api;
  webAppUrl: string | null;
  now?: number;
  /** The clock for the quiet-hours check before each claim (tests fix it). */
  clock?: () => number;
  stopClaiming?: AbortSignal;
  abortSends?: AbortSignal;
  concurrency?: number;
}

async function forEachLimited<T>(items: readonly T[], limit: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await work(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

export async function runBroadcasts({
  db,
  api,
  webAppUrl,
  now = Date.now(),
  clock = Date.now,
  stopClaiming,
  abortSends,
  concurrency = SEND_CONCURRENCY,
}: BroadcastRunOptions): Promise<BroadcastRunResult> {
  const result: BroadcastRunResult = { quiet: false, started: [], sent: 0, failed: 0, blocked: 0, released: 0, finished: [] };
  if (inQuietHours(now)) return { ...result, quiet: true };

  // Claims left by a process that died mid-send.
  const stale = await db.broadcastDelivery.updateMany({
    where: { status: "sending", updatedAt: { lt: new Date(now - STALE_CLAIM_MS) } },
    data: { status: "failed" },
  });
  if (stale.count > 0) log.warn(`Broadcasts: ${stale.count} interrupted sends marked failed (unknown whether they arrived).`);

  const broadcasts = await db.broadcast.findMany({
    where: { status: { in: ["queued", "sending"] } },
    orderBy: { createdAt: "asc" },
    include: { buttonEvent: { select: { slug: true } }, audienceEvent: { select: { shortTitle: true } } },
  });

  for (const b of broadcasts) {
    if (stopClaiming?.aborted || inQuietHours(clock())) break;

    if (b.status === "queued") {
      const audience = audienceFromColumns(b);
      const started = await db.$transaction(async (tx) => {
        const { count } = await tx.broadcast.updateMany({
          where: { id: b.id, status: "queued" },
          data: { status: "sending", startedAt: new Date(now) },
        });
        if (count !== 1) return false; // cancelled a moment ago
        const recipients = audience ? await tx.subscriber.findMany({ where: audienceWhere(audience), select: { id: true } }) : [];
        if (recipients.length > 0) {
          await tx.broadcastDelivery.createMany({
            data: recipients.map((r) => ({ broadcastId: b.id, subscriberId: r.id })),
            skipDuplicates: true,
          });
        }
        return true;
      });
      if (!started) continue;
      result.started.push(b.id);
      log.info(`Broadcast #${b.id}: started (${b.audience}).`);
    }

    const choice: ButtonChoice =
      b.button === "map" ? { kind: "map" } : b.button === "event" && b.buttonEvent ? { kind: "event", slug: b.buttonEvent.slug } : { kind: "none" };
    const button = broadcastButton(choice, webAppUrl);
    const html = broadcastHtml(b.text);
    const options = {
      parse_mode: "HTML" as const,
      link_preview_options: { is_disabled: true },
      ...(button ? { reply_markup: toInlineKeyboard([[button]]) } : {}),
    };

    const pending = await db.broadcastDelivery.findMany({
      where: { broadcastId: b.id, status: "pending" },
      orderBy: { id: "asc" },
      include: { subscriber: { select: { id: true, chatId: true } } },
    });

    await forEachLimited(pending, concurrency, async (d) => {
      if (stopClaiming?.aborted || inQuietHours(clock())) return;
      const { count } = await db.broadcastDelivery.updateMany({ where: { id: d.id, status: "pending" }, data: { status: "sending" } });
      if (count !== 1) return; // claimed elsewhere
      try {
        await api.sendMessage(Number(d.subscriber.chatId), html, options, abortSends as ApiSignal);
        await db.broadcastDelivery.update({ where: { id: d.id }, data: { status: "sent" } });
        result.sent++;
      } catch (err) {
        const kind = classifySendError(err);
        if (kind === "unreachable") {
          await db.broadcastDelivery.update({ where: { id: d.id }, data: { status: "blocked" } });
          await db.subscriber.update({ where: { id: d.subscriber.id }, data: { active: false } });
          result.blocked++;
          log.warn(`Broadcast #${b.id}: subscriber ${d.subscriber.id} blocked the bot; set inactive.`);
        } else if (kind === "temporary") {
          await db.broadcastDelivery.update({ where: { id: d.id }, data: { status: "pending" } });
          result.released++;
          log.warn(`Broadcast #${b.id}: temporary failure for subscriber ${d.subscriber.id}, will retry.`, String(err));
        } else {
          await db.broadcastDelivery.update({ where: { id: d.id }, data: { status: "failed" } });
          result.failed++;
          log.error(`Broadcast #${b.id}: permanent failure for subscriber ${d.subscriber.id}.`, err);
        }
      }
    });

    const waiting = await db.broadcastDelivery.count({ where: { broadcastId: b.id, status: { in: ["pending", "sending"] } } });
    if (waiting > 0) continue;
    const { count: done } = await db.broadcast.updateMany({
      where: { id: b.id, status: "sending" },
      data: { status: "done", finishedAt: new Date(clock()) },
    });
    if (done !== 1) continue;
    const groups = await db.broadcastDelivery.groupBy({ by: ["status"], where: { broadcastId: b.id }, _count: { _all: true } });
    const counts = countDeliveries(groups.map((g) => ({ status: g.status, count: g._count._all })));
    result.finished.push({ id: b.id, audience: b.audience, audienceEventShortTitle: b.audienceEvent?.shortTitle ?? null, counts });
    log.info(`Broadcast #${b.id}: done, ${counts.sent} sent, ${counts.failed} failed, ${counts.blocked} blocked.`);
  }

  return result;
}
