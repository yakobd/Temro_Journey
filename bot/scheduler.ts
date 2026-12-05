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
  adminChatIds: readonly number[];
}

export interface ReminderScheduler {
  /** Start a run now unless one is going; resolves when that run is done. */
  runNow(reason: string): Promise<void>;
  /** Stop the cron jobs and wait for a run in progress. */
  stop(): Promise<void>;
}

export function startReminderScheduler({ db, api, webAppUrl, adminChatIds }: SchedulerOptions): ReminderScheduler {
  let current: Promise<void> | null = null;

  const runNow = (reason: string): Promise<void> => {
    if (current) {
      log.info(`Reminder run (${reason}) skipped: the previous run is still going.`);
      return current;
    }
    current = (async () => {
      try {
        const r = await runReminders({ db, api, webAppUrl });
        log.info(
          `Reminder run (${reason}): ${r.due} due, ${r.sent} sent, ${r.skipped} skipped, ${r.failed} failed, ` +
            `${r.newlyInactive} newly inactive${r.alreadyClaimed ? `, ${r.alreadyClaimed} already claimed` : ""}.`,
        );
        if (r.sent + r.skipped + r.failed + r.newlyInactive > 0) {
          await notifyAdmins(api, adminChatIds, adminSummary(r, r.now));
        }
      } catch (err) {
        log.error(`Reminder run (${reason}) failed:`, err);
        await notifyAdmins(api, adminChatIds, adminError(err instanceof Error ? err.message : String(err)));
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
    async stop() {
      for (const task of tasks) await task.stop();
      if (current) await current;
    },
  };
}
