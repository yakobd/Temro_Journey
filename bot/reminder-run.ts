/**
 * One reminder run: load the data, work out what is due (dueReminders), group
 * it into one message per subscriber and send time (groupBySendTime), then
 * claim and send each reminder exactly once.
 *
 * Exactly once: the ReminderLog row is inserted before sending, and its
 * unique (subscriber, event, offset) constraint decides who sends. If the
 * send fails for a temporary reason the claim is deleted so the next run
 * retries; if the user blocked the bot, they are set inactive and the claim stays.
 * A message with several reminders claims them all first and treats them as
 * one: all released on a temporary failure, all kept when the user blocked us.
 *
 * Shutdown: once `stopClaiming` is aborted, no new reminder is claimed (the
 * next run, e.g. at startup after a restart, picks them up), and the sends
 * already claimed finish normally. If they take too long, `abortSends` cancels
 * them; a cancelled send counts as a temporary failure, so its claim is
 * released and the reminder is sent on the next run. A claimed reminder is
 * therefore never lost; at worst, a send cut off mid-request is delivered twice.
 */

import type { Api } from "grammy";
import { Prisma, type Event, type PrismaClient, type Subscriber } from "../src/generated/prisma/client";
import { toJubileeEvent, type JubileeEvent } from "../src/lib/events";
import { classifySendError } from "./api";
import { dueReminders, groupBySendTime, type DueReminder, type DueResult } from "./due";
import { toInlineKeyboard } from "./keyboard";
import { log } from "./log";
import { combinedReminderMessage, reminderButtons, type RunCounts } from "./messages";
import { rsvpButtons } from "./rsvp";
import { rsvpIdsOf } from "./store";

/** grammY types its signal with the abort-controller shim; a standard AbortSignal works at runtime. */
type ApiSignal = Parameters<Api["sendMessage"]>[3];

/** Sends in flight at once; the throttler sets the actual pace. */
const SEND_CONCURRENCY = 10;

export interface ReminderData {
  events: Map<number, { row: Event; jubilee: JubileeEvent }>;
  subscribers: Map<number, Subscriber>;
  result: DueResult;
}

/** Read everything dueReminders needs and run it. Read-only (used by the preview tool too). */
export async function findDueReminders(db: PrismaClient, now: number): Promise<ReminderData> {
  const [events, subscribers, subscriptions, logs] = await Promise.all([
    db.event.findMany(),
    db.subscriber.findMany(),
    db.subscription.findMany({ select: { subscriberId: true, eventId: true, createdAt: true } }),
    db.reminderLog.findMany({ select: { subscriberId: true, eventId: true, offsetDays: true } }),
  ]);

  const result = dueReminders(
    events.map((e) => ({ id: e.id, startsAt: e.startsAt.getTime(), published: e.published })),
    subscribers.map((s) => ({
      id: s.id,
      active: s.active,
      subscribedAll: s.subscribedAll,
      subscribedAllAt: s.subscribedAllAt?.getTime() ?? null,
    })),
    subscriptions.map((s) => ({ ...s, createdAt: s.createdAt.getTime() })),
    logs,
    now,
  );

  return {
    events: new Map(events.map((row) => [row.id, { row, jubilee: toJubileeEvent(row) }])),
    subscribers: new Map(subscribers.map((s) => [s.id, s])),
    result,
  };
}

export function describeReminder(r: DueReminder, data: ReminderData): string {
  const event = data.events.get(r.eventId)?.row.slug ?? `event ${r.eventId}`;
  const sub = data.subscribers.get(r.subscriberId);
  const who = sub ? `${sub.firstName}${sub.username ? ` @${sub.username}` : ""} (chat ${sub.chatId})` : `subscriber ${r.subscriberId}`;
  return `${event} -${r.offsetDays}d -> ${who}`;
}

async function releaseClaims(db: PrismaClient, ids: readonly number[]): Promise<void> {
  if (ids.length > 0) await db.reminderLog.deleteMany({ where: { id: { in: [...ids] } } });
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

/** Run `work` over `items` with at most `limit` in flight. */
async function forEachLimited<T>(items: readonly T[], limit: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await work(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

export interface RunResult extends RunCounts {
  now: number;
  due: number;
  /** Telegram messages sent (several reminders at one send time share a message) */
  messages: number;
  /** Already claimed by another run (should not happen with one bot process) */
  alreadyClaimed: number;
  /** Not claimed because the bot is shutting down; the next run sends them */
  notStarted: number;
}

export interface RunOptions {
  db: PrismaClient;
  api: Api;
  webAppUrl: string | null;
  now?: number;
  /** Aborted when the bot is shutting down: claim nothing new, finish what is claimed. */
  stopClaiming?: AbortSignal;
  /** Aborted when the shutdown cannot wait any longer: cancel sends in flight (their claims are released). */
  abortSends?: AbortSignal;
  /** Sends in flight at once (tests use 1). */
  concurrency?: number;
}

export async function runReminders({
  db,
  api,
  webAppUrl,
  now = Date.now(),
  stopClaiming,
  abortSends,
  concurrency = SEND_CONCURRENCY,
}: RunOptions): Promise<RunResult> {
  const data = await findDueReminders(db, now);
  const { due, missed } = data.result;
  const counts: RunResult = {
    now,
    due: due.length,
    messages: 0,
    sent: 0,
    skipped: missed.length,
    failed: 0,
    newlyInactive: 0,
    alreadyClaimed: 0,
    notStarted: 0,
  };
  const unreachable = new Set<number>();

  for (const m of missed) log.warn(`Skipped, past the 21:00 deadline: ${describeReminder(m, data)}`);

  // One message per (subscriber, send time); each reminder in it keeps its own ReminderLog claim.
  const batches = groupBySendTime(due);

  await forEachLimited(batches, concurrency, async (batch) => {
    const subscriber = data.subscribers.get(batch.subscriberId)!;
    if (unreachable.has(subscriber.id)) return;
    if (stopClaiming?.aborted) {
      counts.notStarted += batch.reminders.length;
      return;
    }

    // Claim every reminder of the message first. One claimed elsewhere is left out;
    // the message carries the ones this run claimed.
    const claimed: { r: DueReminder; claimId: number }[] = [];
    for (const r of batch.reminders) {
      try {
        const claim = await db.reminderLog.create({
          data: { subscriberId: r.subscriberId, eventId: r.eventId, offsetDays: r.offsetDays },
          select: { id: true },
        });
        claimed.push({ r, claimId: claim.id });
      } catch (err) {
        if (isUniqueViolation(err)) {
          counts.alreadyClaimed++;
          continue;
        }
        // Unexpected database error: give back what this message claimed, so the next run sends it.
        await releaseClaims(db, claimed.map((c) => c.claimId));
        throw err;
      }
    }
    if (claimed.length === 0) return;

    const what = claimed.map((c) => describeReminder(c.r, data)).join(" + ");
    const items = claimed.map((c) => ({ event: data.events.get(c.r.eventId)!.jubilee, offsetDays: c.r.offsetDays }));
    const text = combinedReminderMessage(items);
    // "እገኛለሁ" and "ዝርዝር ይመልከቱ" for each program in the message, then the map and the picker.
    const programs = claimed.map((c) => ({ ...data.events.get(c.r.eventId)!.jubilee, id: c.r.eventId }));
    let going = new Set<number>();
    try {
      going = await rsvpIdsOf(db, subscriber.id, programs.map((e) => e.id));
    } catch (err) {
      // The buttons then all read "እገኛለሁ"; pressing one still records the truth.
      log.warn("Could not read RSVPs for a reminder's buttons:", String(err));
    }
    const keyboard = toInlineKeyboard(reminderButtons(webAppUrl, items.map((i) => i.event), rsvpButtons(programs, going, now)));
    try {
      await api.sendMessage(
        Number(subscriber.chatId),
        text,
        { parse_mode: "HTML", reply_markup: keyboard, link_preview_options: { is_disabled: true } },
        abortSends as ApiSignal,
      );
      counts.sent += claimed.length;
      counts.messages++;
      log.info(`Sent${claimed.length > 1 ? ` (${claimed.length} in one message)` : ""}: ${what}`);
    } catch (err) {
      const kind = classifySendError(err);
      if (kind === "unreachable") {
        // Keep every claim: these reminders are not retried for someone who blocked us.
        unreachable.add(subscriber.id);
        await db.subscriber.update({ where: { id: subscriber.id }, data: { active: false } });
        counts.newlyInactive++;
        log.warn(`Unreachable (blocked the bot or chat gone), set inactive: ${what}`, String(err));
      } else if (kind === "temporary") {
        // Release every claim of the message, so the next run sends all of it again.
        await releaseClaims(db, claimed.map((c) => c.claimId));
        counts.failed += claimed.length;
        log.warn(`Temporary failure, will retry on the next run: ${what}`, String(err));
      } else {
        counts.failed += claimed.length;
        log.error(`Permanent failure, not retrying: ${what}`, err);
      }
    }
  });

  if (counts.notStarted > 0) log.warn(`Shutting down: ${counts.notStarted} reminders left for the next run.`);
  return counts;
}

/** Send a plain-text message to every admin chat; failures are logged, never thrown. */
export async function notifyAdmins(
  api: Api,
  adminChatIds: readonly number[],
  text: string,
  signal?: AbortSignal,
): Promise<void> {
  for (const chatId of adminChatIds) {
    if (signal?.aborted) return;
    try {
      await api.sendMessage(chatId, text, { link_preview_options: { is_disabled: true } }, signal as ApiSignal);
    } catch (err) {
      log.error(`Could not notify admin chat ${chatId}:`, String(err));
    }
  }
}
