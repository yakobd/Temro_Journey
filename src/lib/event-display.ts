/**
 * Display text for a program's time and venue, shared by the web app and the
 * bot. Until the committee confirms them, the placeholders below are shown
 * (never an invented time or place).
 */

import { ethiopianTimeLabel, toAddis } from "./ethiopian-date";
import type { JubileeEvent } from "./events";

export const TIME_TBA = "ሰዓቱ በቅርቡ ይገለጻል";
export const VENUE_TBA = "ቦታው በቅርቡ ይገለጻል";

/** "ከጠዋቱ 3:30 ጀምሮ" (the stored wording), the Ethiopian-clock start time, or TIME_TBA. */
export function eventTimeText(e: Pick<JubileeEvent, "startTimeConfirmed" | "timeLabel" | "startsAt">): string {
  if (!e.startTimeConfirmed) return TIME_TBA;
  if (e.timeLabel) return e.timeLabel;
  const { hour, minute } = toAddis(e.startsAt);
  return ethiopianTimeLabel(hour, minute);
}

export function eventVenueText(e: Pick<JubileeEvent, "venue">): string {
  return e.venue ?? VENUE_TBA;
}
