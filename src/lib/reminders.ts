/**
 * When Telegram reminders for a program are due. Pure: used by the web app's
 * reminder dialog, the bot's confirmations, and (milestone 5) the scheduler.
 *
 * Reminders go out 14, 7 and 3 days before a program, at 09:00 Addis time
 * ("ከጠዋቱ 3:00"), counted in calendar days from the program's day in Addis.
 */

import { addisInstant, ethiopianTimeLabel, gregorianToJdn, jdnToGregorian, toAddis } from "./ethiopian-date";

export const REMINDER_OFFSETS_DAYS = [14, 7, 3] as const;
export type ReminderOffsetDays = (typeof REMINDER_OFFSETS_DAYS)[number];

/** Western hour (Addis) at which reminders are sent. */
export const REMINDER_HOUR = 9;

/**
 * Western hour (Addis) after which a reminder that was not sent that day is
 * skipped: if the bot was down at 09:00 it catches up until 21:00, never later.
 */
export const REMINDER_CATCH_UP_UNTIL_HOUR = 21;
const CATCH_UP_MS = (REMINDER_CATCH_UP_UNTIL_HOUR - REMINDER_HOUR) * 3_600_000;

/** Last moment a reminder due at `at` may still be sent (21:00 Addis the same day). */
export function reminderDeadline(at: number): number {
  return at + CATCH_UP_MS;
}

/** "ከጠዋቱ 3:00" */
export const REMINDER_TIME_LABEL = ethiopianTimeLabel(REMINDER_HOUR);

/** How each offset is said in the UI. */
export const REMINDER_OFFSET_LABELS: Record<ReminderOffsetDays, string> = {
  14: "ከ፪ ሳምንት በፊት",
  7: "ከ፩ ሳምንት በፊት",
  3: "ከ፫ ቀን በፊት",
};

export interface PlannedReminder {
  offsetDays: ReminderOffsetDays;
  /** Instant the reminder is due (ms since epoch) */
  at: number;
}

/** All three reminders for a program, past or not, earliest first. */
export function reminderSchedule(event: { startsAt: number }): PlannedReminder[] {
  const eventDay = gregorianToJdn(toAddis(event.startsAt));
  return REMINDER_OFFSETS_DAYS.map((offsetDays) => ({
    offsetDays,
    at: addisInstant(jdnToGregorian(eventDay - offsetDays), REMINDER_HOUR),
  }));
}

/**
 * The reminders still to come for a program if someone subscribes at `now`.
 * Reminders already due at `now` are left out (they are never sent late).
 */
export function reminderPlan(event: { startsAt: number }, now: number): PlannedReminder[] {
  return reminderSchedule(event).filter((r) => r.at > now);
}
