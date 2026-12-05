/**
 * When Telegram reminders for a program are due. Pure: used by the web app's
 * reminder dialog, the bot's confirmations, and the scheduler.
 *
 * Reminders go out 14, 7 and 3 days before a program at 09:00 Addis time
 * ("ከጠዋቱ 3:00"), and the evening before at 18:00 ("ከምሽቱ 12:00"), counted in
 * calendar days from the program's day in Addis.
 */

import { addisInstant, ethiopianTimeLabel, gregorianToJdn, jdnToGregorian, toAddis } from "./ethiopian-date";

export const REMINDER_OFFSETS_DAYS = [14, 7, 3, 1] as const;
export type ReminderOffsetDays = (typeof REMINDER_OFFSETS_DAYS)[number];

/** Western hour (Addis) at which each reminder is sent. */
export const REMINDER_HOURS: Record<ReminderOffsetDays, number> = { 14: 9, 7: 9, 3: 9, 1: 18 };

/**
 * Western hour (Addis) after which a reminder not yet sent that day is
 * skipped: if the bot was down at send time it catches up until 21:00 the
 * same day, never later.
 */
export const REMINDER_CATCH_UP_UNTIL_HOUR = 21;

/** Last moment a reminder due at `at` may still be sent (21:00 Addis the same day). */
export function reminderDeadline(at: number): number {
  return addisInstant(toAddis(at), REMINDER_CATCH_UP_UNTIL_HOUR);
}

/** "ከጠዋቱ 3:00" or, for the evening before, "ከምሽቱ 12:00" */
export function reminderTimeLabel(offsetDays: ReminderOffsetDays): string {
  return ethiopianTimeLabel(REMINDER_HOURS[offsetDays]);
}

/** How each offset is said in the UI (in words: Ge'ez numerals are only for dates and stop numbers). */
export const REMINDER_OFFSET_LABELS: Record<ReminderOffsetDays, string> = {
  14: "ከሁለት ሳምንት በፊት",
  7: "ከአንድ ሳምንት በፊት",
  3: "ከሦስት ቀን በፊት",
  1: "ከአንድ ቀን በፊት",
};

export interface PlannedReminder {
  offsetDays: ReminderOffsetDays;
  /** Instant the reminder is due (ms since epoch) */
  at: number;
}

/** All reminders for a program, past or not, earliest first. */
export function reminderSchedule(event: { startsAt: number }): PlannedReminder[] {
  const eventDay = gregorianToJdn(toAddis(event.startsAt));
  return REMINDER_OFFSETS_DAYS.map((offsetDays) => ({
    offsetDays,
    at: addisInstant(jdnToGregorian(eventDay - offsetDays), REMINDER_HOURS[offsetDays]),
  }));
}

/**
 * The reminders still to come for a program if someone subscribes at `now`.
 * Reminders already due at `now` are left out (they are never sent late).
 */
export function reminderPlan(event: { startsAt: number }, now: number): PlannedReminder[] {
  return reminderSchedule(event).filter((r) => r.at > now);
}
