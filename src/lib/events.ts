/**
 * The 14 jubilee programs, loaded from reference/events.json (the source of
 * truth until milestone 3 moves them into Postgres).
 */

import rawFile from "../../reference/events.json";
import {
  addisInstant,
  ethiopianToGregorian,
  parseIsoDate,
  type EthiopianDate,
} from "./ethiopian-date";

export interface Speaker {
  /** e.g. "ፕሮፌሰር" */
  title: string;
  name: string;
  /** Path under /public, e.g. "/images/aba-hailegabriel.jpg" */
  photo: string | null;
}

export interface JubileeEvent {
  /** 1-based position on the route */
  order: number;
  slug: string;
  title: string;
  shortTitle: string;
  /** Ethiopian date as printed on the flyer */
  ec: EthiopianDate;
  /** Gregorian date in Addis Ababa, "YYYY-MM-DD" */
  date: string;
  /** Western 24-hour start time in Addis Ababa, "HH:MM". 09:30 is a placeholder unless confirmed. */
  startTime: string;
  startTimeConfirmed: boolean;
  /** Ethiopian-clock label for the time, when confirmed (e.g. "ከጠዋቱ 3:30 ጀምሮ") */
  timeLabel: string | null;
  venue: string | null;
  isFinale: boolean;
  topic: string | null;
  topicSubtitle: string | null;
  speaker: Speaker | null;
  /** Sub-programs, e.g. "ሀ) የሕፃናት መርሐግብር" */
  parts: string[];
  /** Real start instant (ms since epoch) */
  startsAt: number;
}

export type EventStatus = "past" | "live" | "next" | "upcoming";

/** How long after its start an event counts as "live" (as in the prototype). */
export const LIVE_WINDOW_MS = 6 * 3_600_000;

// ---------------------------------------------------------------------------
// Loading

interface RawEvent {
  order: number;
  slug: string;
  title: string;
  shortTitle: string;
  ec: { year: number; month: number; monthName?: string; day: number };
  date: string;
  startTime: string;
  startTimeConfirmed: boolean;
  timeLabel?: string | null;
  venue?: string | null;
  isFinale?: boolean;
  topic?: string;
  topicSubtitle?: string;
  speaker?: { title: string; name: string; photo?: string | null };
  parts?: string[];
}

function parseEvent(raw: RawEvent): JubileeEvent {
  const greg = parseIsoDate(raw.date);
  const ecGreg = ethiopianToGregorian(raw.ec);
  if (ecGreg.year !== greg.year || ecGreg.month !== greg.month || ecGreg.day !== greg.day) {
    throw new Error(`events.json: "${raw.slug}" Ethiopian date does not match ${raw.date}`);
  }
  const time = /^(\d{2}):(\d{2})$/.exec(raw.startTime);
  if (!time) throw new Error(`events.json: "${raw.slug}" startTime must be HH:MM`);

  return {
    order: raw.order,
    slug: raw.slug,
    title: raw.title,
    shortTitle: raw.shortTitle,
    ec: { year: raw.ec.year, month: raw.ec.month, day: raw.ec.day },
    date: raw.date,
    startTime: raw.startTime,
    startTimeConfirmed: raw.startTimeConfirmed,
    timeLabel: raw.timeLabel ?? null,
    venue: raw.venue ?? null,
    isFinale: raw.isFinale ?? false,
    topic: raw.topic ?? null,
    topicSubtitle: raw.topicSubtitle ?? null,
    speaker: raw.speaker
      ? { title: raw.speaker.title, name: raw.speaker.name, photo: raw.speaker.photo ?? null }
      : null,
    parts: raw.parts ?? [],
    startsAt: addisInstant(greg, Number(time[1]), Number(time[2])),
  };
}

/** Parse and validate an events file; events come back sorted by start time. */
export function loadEvents(file: { events: RawEvent[] }): JubileeEvent[] {
  return file.events.map(parseEvent).sort((a, b) => a.startsAt - b.startsAt);
}

// TODO(open question): program 1's day (ኅዳር ፲፫) was read from a blurry flyer; confirm with the committee.
// TODO(open question): the flyer lists programs 8 and 9 in a different order than by date; we order by date.
export const EVENTS: readonly JubileeEvent[] = loadEvents(rawFile as { events: RawEvent[] });

// ---------------------------------------------------------------------------
// Status

/** An event is over once its live window has passed. */
function isOver(event: JubileeEvent, now: number): boolean {
  return now > event.startsAt + LIVE_WINDOW_MS;
}

/**
 * The event the journey is heading to: the first one not yet over.
 * While an event is live it is still the "next" destination. Undefined once the finale is over.
 */
export function getNextEvent(
  now: number,
  events: readonly JubileeEvent[] = EVENTS,
): JubileeEvent | undefined {
  return events.find((e) => !isOver(e, now));
}

/**
 * Status of one event at `now`:
 * - past: its live window (6h from start) is over
 * - live: started, live window not over
 * - next: the first event not yet started (and nothing is live)
 * - upcoming: everything after that
 *
 * As in the prototype, while an event is live no other event is "next".
 */
export function getStatus(
  event: JubileeEvent,
  now: number,
  events: readonly JubileeEvent[] = EVENTS,
): EventStatus {
  if (isOver(event, now)) return "past";
  if (now >= event.startsAt) return "live";
  return getNextEvent(now, events)?.slug === event.slug ? "next" : "upcoming";
}

/** 0 at the first event's start, 1 at the finale's start. */
export function journeyProgress(now: number, events: readonly JubileeEvent[] = EVENTS): number {
  const t0 = events[0].startsAt;
  const t1 = events[events.length - 1].startsAt;
  return Math.min(1, Math.max(0, (now - t0) / (t1 - t0)));
}
