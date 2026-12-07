/**
 * Checks the message queue every 30 seconds (and once at startup) and sends what is due
 * (bot/broadcast-run.ts), then the inbox replies (bot/inbox-run.ts); once an hour it also
 * deletes inbox messages older than 90 days. One run at a time. Shuts down like the reminder scheduler: no new
 * claims at once, sends in flight finish, and after the grace period they are cancelled
 * (their claims go back to pending, so nothing is lost).
 */

import type { Api } from "grammy";
import type { PrismaClient } from "../src/generated/prisma/client";
import { log } from "./log";
import { broadcastSummary } from "./messages";
import { runBroadcasts } from "./broadcast-run";
import { purgeOldInbox, runInboxReplies } from "./inbox-run";
import { notifyAdmins } from "./reminder-run";
import { ABORT_RESERVE_MS, SHUTDOWN_GRACE_MS, type StopResult } from "./scheduler";

export const BROADCAST_POLL_MS = 30_000;
const PURGE_EVERY_MS = 60 * 60_000;

export interface BroadcastSenderOptions {
  db: PrismaClient;
  api: Api;
  webAppUrl: string | null;
  /** Who gets the one-line summary when a message is done (owners and admins who asked). */
  summaryChatIds: () => Promise<readonly number[]>;
  /** Replace runBroadcasts, runInboxReplies and purgeOldInbox in tests. */
  run?: typeof runBroadcasts;
  inboxRun?: typeof runInboxReplies;
  purge?: typeof purgeOldInbox;
}

export interface BroadcastSender {
  runNow(reason: string): Promise<void>;
  stop(graceMs?: number): Promise<StopResult>;
}

const sleep = (ms: number) => new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), ms).unref());

export function startBroadcastSender({
  db,
  api,
  webAppUrl,
  summaryChatIds,
  run = runBroadcasts,
  inboxRun = runInboxReplies,
  purge = purgeOldInbox,
}: BroadcastSenderOptions): BroadcastSender {
  let current: Promise<void> | null = null;
  let lastPurge = 0;
  const stopClaiming = new AbortController();
  const abortSends = new AbortController();

  const runNow = (reason: string): Promise<void> => {
    if (stopClaiming.signal.aborted) return current ?? Promise.resolve();
    if (current) return current;
    current = (async () => {
      try {
        const r = await run({ db, api, webAppUrl, stopClaiming: stopClaiming.signal, abortSends: abortSends.signal });
        if (r.sent + r.failed + r.blocked + r.released > 0) {
          log.info(`Broadcast run (${reason}): ${r.sent} sent, ${r.failed} failed, ${r.blocked} blocked, ${r.released} left for the next run.`);
        }
        if (r.finished.length > 0) {
          const chats = await summaryChatIds();
          for (const f of r.finished) await notifyAdmins(api, chats, broadcastSummary(f), abortSends.signal);
        }
      } catch (err) {
        log.error(`Broadcast run (${reason}) failed:`, err);
      }
      try {
        const r = await inboxRun({ db, api, stopClaiming: stopClaiming.signal, abortSends: abortSends.signal });
        if (r.sent + r.failed + r.blocked + r.released > 0) {
          log.info(`Inbox replies (${reason}): ${r.sent} sent, ${r.failed} failed, ${r.blocked} blocked, ${r.released} left for the next run.`);
        }
        if (Date.now() - lastPurge >= PURGE_EVERY_MS && !stopClaiming.signal.aborted) {
          lastPurge = Date.now();
          await purge(db);
        }
      } catch (err) {
        log.error(`Inbox run (${reason}) failed:`, err);
      } finally {
        current = null;
      }
    })();
    return current;
  };

  const timer = setInterval(() => void runNow("poll"), BROADCAST_POLL_MS);
  log.info(`Message queue checked every ${BROADCAST_POLL_MS / 1000} s (nothing is sent from 21:00 to 07:00 Addis).`);

  return {
    runNow,
    async stop(graceMs = SHUTDOWN_GRACE_MS) {
      stopClaiming.abort();
      clearInterval(timer);
      const running = current;
      if (!running) return "idle";
      const softMs = Math.max(0, graceMs - ABORT_RESERVE_MS);
      if ((await Promise.race([running, sleep(softMs)])) !== "timeout") return "finished";
      abortSends.abort();
      if ((await Promise.race([running, sleep(graceMs - softMs)])) !== "timeout") return "cancelled";
      return "timed out";
    },
  };
}
