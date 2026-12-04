/**
 * Jubilee events as plain objects, and the pure logic that works on them
 * (status, next stop, journey progress). Safe to import from client components:
 * no database or file access here.
 */

import { ethiopianDateAt, type EthiopianDate } from "./ethiopian-date";

export interface Speaker {
  /** e.g. "ፕሮፌሰር" */
  title: string;
  name: string;
  /** Path under /public, e.g. "/images/aba-hailegabriel.jpg" */
  photo: string | null;
}

/** An event as the UI uses it. */
export interface JubileeEvent {
  slug: string;
  /** 1-based stop number on the route */
  order: number;
  title: string;
  shortTitle: string;
  /** Real start instant (ms since epoch). 09:30 Addis is a placeholder unless startTimeConfirmed. */
  startsAt: number;
  /** Ethiopian date of startsAt in Addis Ababa (derived) */
  ec: EthiopianDate;
  startTimeConfirmed: boolean;
  /** Ethiopian-clock wording for the time, when confirmed (e.g. "ከጠዋቱ 3:30 ጀምሮ") */
  timeLabel: string | null;
  venue: string | null;
  topic: string | null;
  topicSubtitle: string | null;
  speaker: Speaker | null;
  /** Sub-programs, e.g. "ሀ) የሕፃናት መርሐግብር" */
  parts: string[];
  isFinale: boolean;
}

/**
 * The stored shape of an event: a database row, or a record parsed from
 * reference/events.json. Flat speaker fields, as in the database.
 */
export interface EventRecord {
  slug: string;
  order: number;
  title: string;
  shortTitle: string;
  startsAt: Date | number;
  startTimeConfirmed: boolean;
  timeLabel: string | null;
  venue: string | null;
  topic: string | null;
  topicSubtitle: string | null;
  speakerTitle: string | null;
  speakerName: string | null;
  speakerPhoto: string | null;
  parts: string[];
  isFinale: boolean;
}

export type EventStatus = "past" | "live" | "next" | "upcoming";

/** How long after its start an event counts as "live" (as in the prototype). */
export const LIVE_WINDOW_MS = 6 * 3_600_000;

/** Convert a stored record to the UI shape. */
export function toJubileeEvent(r: EventRecord): JubileeEvent {
  const startsAt = typeof r.startsAt === "number" ? r.startsAt : r.startsAt.getTime();
  return {
    slug: r.slug,
    order: r.order,
    title: r.title,
    shortTitle: r.shortTitle,
    startsAt,
    ec: ethiopianDateAt(startsAt),
    startTimeConfirmed: r.startTimeConfirmed,
    timeLabel: r.timeLabel,
    venue: r.venue,
    topic: r.topic,
    topicSubtitle: r.topicSubtitle,
    speaker: r.speakerName
      ? { title: r.speakerTitle ?? "", name: r.speakerName, photo: r.speakerPhoto }
      : null,
    parts: [...r.parts],
    isFinale: r.isFinale,
  };
}

/** Convert and sort by start time. */
export function toJubileeEvents(records: readonly EventRecord[]): JubileeEvent[] {
  return records.map(toJubileeEvent).sort((a, b) => a.startsAt - b.startsAt);
}

// ---------------------------------------------------------------------------
// Status

/** An event is over once its live window has passed. */
function isOver(event: JubileeEvent, now: number): boolean {
  return now > event.startsAt + LIVE_WINDOW_MS;
}

/**
 * The event the journey is heading to: the first one (by start time) not yet over.
 * While an event is live it is still the "next" destination. Undefined once the finale is over.
 * `events` must be sorted by start time.
 */
export function getNextEvent(now: number, events: readonly JubileeEvent[]): JubileeEvent | undefined {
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
export function getStatus(event: JubileeEvent, now: number, events: readonly JubileeEvent[]): EventStatus {
  if (isOver(event, now)) return "past";
  if (now >= event.startsAt) return "live";
  return getNextEvent(now, events)?.slug === event.slug ? "next" : "upcoming";
}

/** 0 at the first event's start, 1 at the last event's start. `events` must be sorted by start time. */
export function journeyProgress(now: number, events: readonly JubileeEvent[]): number {
  const t0 = events[0].startsAt;
  const t1 = events[events.length - 1].startsAt;
  if (t1 <= t0) return now >= t0 ? 1 : 0;
  return Math.min(1, Math.max(0, (now - t0) / (t1 - t0)));
}
