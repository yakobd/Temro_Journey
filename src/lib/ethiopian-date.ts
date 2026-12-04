/**
 * Ethiopian calendar and clock helpers.
 *
 * We always store real instants (ms since epoch). Everything here is for
 * display: converting an instant to the civil date and time in Addis Ababa,
 * then to the Ethiopian calendar and the Ethiopian clock.
 *
 * Calendar: 12 months of 30 days, then ጳጉሜ (5 days, 6 in a leap year).
 * An Ethiopian year Y is a leap year when Y % 4 === 3. For 2019 E.C.,
 * መስከረም 1 = 2026-09-11.
 *
 * Conversion goes through the Julian Day Number (JDN), which is exact for
 * any date, not just 2019 E.C.
 */

import { gz } from "./geez";

/** Addis Ababa is UTC+3 all year (no daylight saving). */
export const ADDIS_UTC_OFFSET_HOURS = 3;
const ADDIS_OFFSET_MS = ADDIS_UTC_OFFSET_HOURS * 3_600_000;
const DAY_MS = 86_400_000;

export const ETHIOPIAN_MONTHS = [
  "መስከረም",
  "ጥቅምት",
  "ኅዳር",
  "ታኅሣሥ",
  "ጥር",
  "የካቲት",
  "መጋቢት",
  "ሚያዝያ",
  "ግንቦት",
  "ሰኔ",
  "ሐምሌ",
  "ነሐሴ",
  "ጳጉሜ",
] as const;

/** Index 0 is Sunday, as in `Date#getUTCDay()`. */
export const WEEKDAYS = ["እሑድ", "ሰኞ", "ማክሰኞ", "ረቡዕ", "ሐሙስ", "ዓርብ", "ቅዳሜ"] as const;

const GREGORIAN_MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/** A calendar date. `month` is 1-based in both calendars. */
export interface CivilDate {
  year: number;
  month: number;
  day: number;
}

export type GregorianDate = CivilDate;
export type EthiopianDate = CivilDate;

/** Civil date and time in Addis Ababa for one instant. */
export interface AddisDateTime extends GregorianDate {
  /** 0 = Sunday … 6 = Saturday */
  weekday: number;
  /** Western 24-hour clock, 0–23 */
  hour: number;
  minute: number;
}

// Era constant for the Amete Mihret era in the standard (Beyene–Kudlek) JDN algorithm.
const ETHIOPIC_EPOCH_OFFSET = 1_723_856;

// ---------------------------------------------------------------------------
// Julian Day Number conversions

/** Gregorian date → Julian Day Number. */
export function gregorianToJdn({ year, month, day }: GregorianDate): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

/** Julian Day Number → Gregorian date. */
export function jdnToGregorian(jdn: number): GregorianDate {
  const a = jdn + 32044;
  const b = Math.floor((4 * a + 3) / 146097);
  const c = a - Math.floor((146097 * b) / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  return {
    day: e - Math.floor((153 * m + 2) / 5) + 1,
    month: m + 3 - 12 * Math.floor(m / 10),
    year: 100 * b + d - 4800 + Math.floor(m / 10),
  };
}

/** Ethiopian date → Julian Day Number. */
export function ethiopianToJdn({ year, month, day }: EthiopianDate): number {
  return ETHIOPIC_EPOCH_OFFSET + 365 + 365 * (year - 1) + Math.floor(year / 4) + 30 * month + day - 31;
}

/** Julian Day Number → Ethiopian date. */
export function jdnToEthiopian(jdn: number): EthiopianDate {
  const r = (((jdn - ETHIOPIC_EPOCH_OFFSET) % 1461) + 1461) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  return {
    year: 4 * Math.floor((jdn - ETHIOPIC_EPOCH_OFFSET) / 1461) + Math.floor(r / 365) - Math.floor(r / 1460),
    month: Math.floor(n / 30) + 1,
    day: (n % 30) + 1,
  };
}

// ---------------------------------------------------------------------------
// Calendar conversions

export function gregorianToEthiopian(date: GregorianDate): EthiopianDate {
  return jdnToEthiopian(gregorianToJdn(date));
}

export function ethiopianToGregorian(date: EthiopianDate): GregorianDate {
  return jdnToGregorian(ethiopianToJdn(date));
}

/** Weekday (0 = Sunday) of a Gregorian date. */
export function weekdayOf(date: GregorianDate): number {
  // JDN 0 was a Monday, so (jdn + 1) % 7 gives 0 for Sunday.
  return (gregorianToJdn(date) + 1) % 7;
}

/** Parse "YYYY-MM-DD". */
export function parseIsoDate(iso: string): GregorianDate {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error(`Expected YYYY-MM-DD, got "${iso}"`);
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
}

// ---------------------------------------------------------------------------
// Instants in Addis Ababa

/** Instant for a wall-clock time in Addis Ababa. */
export function addisInstant(date: GregorianDate, hour = 0, minute = 0): number {
  return Date.UTC(date.year, date.month - 1, date.day, hour, minute) - ADDIS_OFFSET_MS;
}

/** Civil date and time in Addis Ababa at an instant. */
export function toAddis(instant: number | Date): AddisDateTime {
  const d = new Date((typeof instant === "number" ? instant : instant.getTime()) + ADDIS_OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    weekday: d.getUTCDay(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
  };
}

/** Ethiopian date of an instant, as seen in Addis Ababa. */
export function ethiopianDateAt(instant: number | Date): EthiopianDate {
  return gregorianToEthiopian(toAddis(instant));
}

/** Whole days from `from` to `to`, rounded up (the prototype's "በN ቀን"). */
export function daysUntil(to: number, from: number): number {
  return Math.ceil((to - from) / DAY_MS);
}

// ---------------------------------------------------------------------------
// Display

export function ethiopianMonthName(month: number): string {
  const name = ETHIOPIAN_MONTHS[month - 1];
  if (!name) throw new RangeError(`Ethiopian month must be 1–13, got ${month}`);
  return name;
}

export function weekdayName(weekday: number): string {
  const name = WEEKDAYS[weekday];
  if (!name) throw new RangeError(`Weekday must be 0–6, got ${weekday}`);
  return name;
}

/** "ኅዳር ፳፯" */
export function formatEthiopianMonthDay(date: EthiopianDate): string {
  return `${ethiopianMonthName(date.month)} ${gz(date.day)}`;
}

/** "እሑድ ኅዳር ፳፯ ቀን ፳፻፲፱ ዓ.ም" for an instant (in Addis Ababa). */
export function formatEthiopianLong(instant: number): string {
  const addis = toAddis(instant);
  const ec = gregorianToEthiopian(addis);
  return `${weekdayName(addis.weekday)} ${formatEthiopianMonthDay(ec)} ቀን ${gz(ec.year)} ዓ.ም`;
}

/** "እሑድ ኅዳር ፳፯" for an instant (in Addis Ababa). */
export function formatEthiopianWeekdayMonthDay(instant: number): string {
  const addis = toAddis(instant);
  return `${weekdayName(addis.weekday)} ${formatEthiopianMonthDay(gregorianToEthiopian(addis))}`;
}

/** "6 Dec 2026" for an instant in Addis Ababa (same as the prototype's en-GB format, without Intl). */
export function formatGregorianShort(instant: number): string {
  const { day, month, year } = toAddis(instant);
  return `${day} ${GREGORIAN_MONTHS_SHORT[month - 1]} ${year}`;
}

// ---------------------------------------------------------------------------
// Ethiopian clock

/**
 * Part of the day, in the prefix form the committee uses ("ከጠዋቱ 3:30").
 * Western 06:00–11:59 ከጠዋቱ, 12:00–17:59 ከቀኑ, 18:00–23:59 ከምሽቱ, 00:00–05:59 ከሌሊቱ.
 */
export type EthiopianDayPart = "ከጠዋቱ" | "ከቀኑ" | "ከምሽቱ" | "ከሌሊቱ";

export interface EthiopianTime {
  /** 1–12 */
  hour: number;
  minute: number;
  part: EthiopianDayPart;
}

/** Western 24-hour time → Ethiopian clock (Ethiopian hour = Western hour − 6). */
export function toEthiopianTime(westernHour: number, minute = 0): EthiopianTime {
  if (!Number.isInteger(westernHour) || westernHour < 0 || westernHour > 23) {
    throw new RangeError(`Hour must be 0–23, got ${westernHour}`);
  }
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
    throw new RangeError(`Minute must be 0–59, got ${minute}`);
  }
  const h12 = (((westernHour - 6) % 12) + 12) % 12;
  const part: EthiopianDayPart =
    westernHour >= 6 && westernHour < 12
      ? "ከጠዋቱ"
      : westernHour >= 12 && westernHour < 18
        ? "ከቀኑ"
        : westernHour >= 18
          ? "ከምሽቱ"
          : "ከሌሊቱ";
  return { hour: h12 === 0 ? 12 : h12, minute, part };
}

/** "ከጠዋቱ 3:30" for Western 09:30. */
export function ethiopianTimeLabel(westernHour: number, minute = 0): string {
  const t = toEthiopianTime(westernHour, minute);
  return `${t.part} ${t.hour}:${String(t.minute).padStart(2, "0")}`;
}

/** "ከጠዋቱ 3:30" from a "HH:MM" string. */
export function ethiopianTimeLabelFromHhmm(hhmm: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) throw new Error(`Expected HH:MM, got "${hhmm}"`);
  return ethiopianTimeLabel(Number(m[1]), Number(m[2]));
}
