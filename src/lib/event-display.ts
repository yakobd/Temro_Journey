/**
 * Display text for a program's date, time and venue, shared by the web app,
 * the bot and the admin page. Until the committee confirms the time and venue,
 * the placeholders below are shown (never an invented time or place).
 *
 * Dates: a program of several days shows every form as a range, counted from
 * its first day (startsAt) to its last day (endDate):
 *   eventDateLong     "ሰኞ ጥር ፲ እና ማክሰኞ ጥር ፲፩ ቀን ፳፻፲፱ ዓ.ም"   (one day: "እሑድ ኅዳር ፳፯ ቀን ፳፻፲፱ ዓ.ም")
 *   eventDateWeekday  "ሰኞ ጥር ፲ እና ማክሰኞ ጥር ፲፩"                 (one day: "እሑድ ኅዳር ፳፯")
 *   eventDateShort    "ጥር ፲–፲፩", where space is tight            (one day: "ኅዳር ፳፯")
 *   eventDateGregorian "18–19 Jan 2027"                            (one day: "6 Dec 2026")
 * Two days are joined with "እና"; three or more read "ከ… እስከ …".
 */

import {
  ethiopianTimeLabel,
  formatEthiopianMonthDay,
  formatGregorianShort,
  gregorianToEthiopian,
  toAddis,
  weekdayName,
  weekdayOf,
  gregorianToJdn,
  type GregorianDate,
} from "./ethiopian-date";
import { gz } from "./geez";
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

// ---------------------------------------------------------------------------
// Dates

type Dated = Pick<JubileeEvent, "startsAt" | "endDate">;

const GREGORIAN_MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** First and last day (Addis, Gregorian), or null for a one-day program. */
function span(e: Dated): { first: GregorianDate; last: GregorianDate } | null {
  if (!e.endDate) return null;
  const { year, month, day } = toAddis(e.startsAt);
  return { first: { year, month, day }, last: e.endDate };
}

/** "ሰኞ ጥር ፲" */
function weekdayMonthDay(d: GregorianDate): string {
  return `${weekdayName(weekdayOf(d))} ${formatEthiopianMonthDay(gregorianToEthiopian(d))}`;
}

/** "A እና B" for two days, "ከA እስከ B" for more. */
function joinRange(first: GregorianDate, last: GregorianDate, a: string, b: string): string {
  return gregorianToJdn(last) - gregorianToJdn(first) === 1 ? `${a} እና ${b}` : `ከ${a} እስከ ${b}`;
}

/** "ሰኞ ጥር ፲ እና ማክሰኞ ጥር ፲፩" (one day: "እሑድ ኅዳር ፳፯") */
export function eventDateWeekday(e: Dated): string {
  const s = span(e);
  if (!s) return weekdayMonthDay(toAddis(e.startsAt));
  return joinRange(s.first, s.last, weekdayMonthDay(s.first), weekdayMonthDay(s.last));
}

/** "ሰኞ ጥር ፲ እና ማክሰኞ ጥር ፲፩ ቀን ፳፻፲፱ ዓ.ም" (one day: "እሑድ ኅዳር ፳፯ ቀን ፳፻፲፱ ዓ.ም") */
export function eventDateLong(e: Dated): string {
  const s = span(e);
  const firstYear = gregorianToEthiopian(s?.first ?? toAddis(e.startsAt)).year;
  if (!s) return `${eventDateWeekday(e)} ቀን ${gz(firstYear)} ዓ.ም`;
  const lastYear = gregorianToEthiopian(s.last).year;
  if (lastYear === firstYear) return `${eventDateWeekday(e)} ቀን ${gz(firstYear)} ዓ.ም`;
  // Across a new year (ጳጉሜ into መስከረም): each day with its own year.
  return joinRange(
    s.first,
    s.last,
    `${weekdayMonthDay(s.first)} ${gz(firstYear)} ዓ.ም`,
    `${weekdayMonthDay(s.last)} ${gz(lastYear)} ዓ.ም`,
  );
}

/** "ጥር ፲–፲፩", or "ጥር ፴–የካቲት ፩" across a month (one day: "ኅዳር ፳፯"). */
export function eventDateShort(e: Dated): string {
  const s = span(e);
  if (!s) return formatEthiopianMonthDay(gregorianToEthiopian(toAddis(e.startsAt)));
  const a = gregorianToEthiopian(s.first);
  const b = gregorianToEthiopian(s.last);
  const end = a.month === b.month && a.year === b.year ? gz(b.day) : formatEthiopianMonthDay(b);
  return `${formatEthiopianMonthDay(a)}–${end}`;
}

/** "18–19 Jan 2027", "31 Jan–1 Feb 2027", "31 Dec 2026–1 Jan 2027" (one day: "6 Dec 2026"). */
export function eventDateGregorian(e: Dated): string {
  const s = span(e);
  if (!s) return formatGregorianShort(e.startsAt);
  const { first: a, last: b } = s;
  const mon = (d: GregorianDate) => GREGORIAN_MONTHS_SHORT[d.month - 1];
  if (a.year !== b.year) return `${a.day} ${mon(a)} ${a.year}–${b.day} ${mon(b)} ${b.year}`;
  if (a.month !== b.month) return `${a.day} ${mon(a)}–${b.day} ${mon(b)} ${b.year}`;
  return `${a.day}–${b.day} ${mon(b)} ${b.year}`;
}

/** On a map pin: the weekday form for one day, the compact range for several (pins are small). */
export function eventDatePin(e: Dated): string {
  return e.endDate ? eventDateShort(e) : eventDateWeekday(e);
}
