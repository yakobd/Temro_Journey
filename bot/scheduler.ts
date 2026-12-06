/**
 * Reminder schedule inside the bot process (node-cron, Addis Ababa time):
 * every 30 minutes from 09:00 to 21:00. That covers the 09:00 reminders, the
 * 18:00 evening-before reminder, and catching up after downtime until the
 * 21:00 deadline. Plus once at startup. Only one run at a time.
 */

import cron from "node-cron";
import type { Api } from "grammy";
import type { PrismaClient } from "../src/generated/prisma/client";
import { log } from "./log";
import { adminError, adminSummary } from "./messages";
import { notifyAdmins, runReminders } from "./reminder-run";

export const TIMEZONE = "Africa/Addis_Ababa";
/** 09:00, 09:30 … 20:30, and 21:00 (the catch-up deadline). */
export const REMINDER_CRON = ["0,30 9-20 * * *", "0 21 * * *"] as const;

export interface SchedulerOptions {
  db: PrismaClient;
  api: Api;
  webAppUrl: string | null;
  /** Who gets the run summary and error alerts: owners, plus admins who asked for summaries. */
  summaryChatIds: () => Promise<readonly number[]>;
  /** Replaces runReminders in tests. */
  run?: typeof runReminders;
}

/** How long a shutdown waits for a reminder run in progress (PM2's kill_timeout is a little longer). */
export const SHUTDOWN_GRACE_MS = 30_000;
/** Part of the grace period kept for cancelling sends and releasing their claims. */
export const ABORT_RESERVE_MS = 5_000;

export type StopResult = "idle" | "finished" | "cancelled" | "timed out";

export interface ReminderScheduler {
  /** Start a run now unless one is going (or the scheduler is stopping); resolves when that run is done. */
  runNow(reason: string): Promise<void>;
  /**
   * Stop the cron jobs and let a run in progress finish: it claims nothing new
   * and completes the sends it has claimed. After graceMs − ABORT_RESERVE_MS,
   * sends still in flight are cancelled (their claims released); after graceMs
   * it gives up waiting.
   */
  stop(graceMs?: number): Promise<StopResult>;
}

const sleep = (ms: number) => new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), ms).unref());

export function startReminderScheduler({
  db,
  api,
  webAppUrl,
  summaryChatIds,
  run = runReminders,
}: SchedulerOptions): ReminderScheduler {
  let current: Promise<void> | null = null;
  const stopClaiming = new AbortController();
  const abortSends = new AbortController();

  const runNow = (reason: string): Promise<void> => {
    if (stopClaiming.signal.aborted) {
      log.info(`Reminder run (${reason}) skipped: shutting down.`);
      return current ?? Promise.resolve();
    }
    if (current) {
      log.info(`Reminder run (${reason}) skipped: the previous run is still going.`);
      return current;
    }
    current = (async () => {
      try {
        const r = await run({
          db,
          api,
          webAppUrl,
          stopClaiming: stopClaiming.signal,
          abortSends: abortSends.signal,
        });
        log.info(
          `Reminder run (${reason}): ${r.due} due, ${r.sent} sent in ${r.messages} messages, ${r.skipped} skipped, ${r.failed} failed, ` +
            `${r.newlyInactive} newly inactive${r.alreadyClaimed ? `, ${r.alreadyClaimed} already claimed` : ""}` +
            `${r.notStarted ? `, ${r.notStarted} left for the next run (shutting down)` : ""}.`,
        );
        if (r.sent + r.skipped + r.failed + r.newlyInactive > 0) {
          await notifyAdmins(api, await summaryChatIds(), adminSummary(r, r.now), abortSends.signal);
        }
      } catch (err) {
        log.error(`Reminder run (${reason}) failed:`, err);
        await notifyAdmins(api, await summaryChatIds(), adminError(err instanceof Error ? err.message : String(err)), abortSends.signal);
      } finally {
        current = null;
      }
    })();
    return current;
  };

  const tasks = REMINDER_CRON.map((expr) =>
    cron.schedule(expr, () => runNow(`cron ${expr}`), { timezone: TIMEZONE, name: `reminders ${expr}` }),
  );
  log.info(`Reminder schedule (${TIMEZONE}): ${REMINDER_CRON.join(" and ")}.`);

  return {
    runNow,
    async stop(graceMs = SHUTDOWN_GRACE_MS) {
      stopClaiming.abort();
      for (const task of tasks) await task.stop();
      const running = current;
      if (!running) return "idle";

      log.info(`Waiting for the reminder run in progress (up to ${Math.round(graceMs / 1000)} s)...`);
      const softMs = Math.max(0, graceMs - ABORT_RESERVE_MS);
      if ((await Promise.race([running, sleep(softMs)])) !== "timeout") return "finished";

      log.warn("The reminder run is still sending: cancelling the sends in flight (their claims are released).");
      abortSends.abort();
      if ((await Promise.race([running, sleep(graceMs - softMs)])) !== "timeout") return "cancelled";
      return "timed out";
    },
  };
}
