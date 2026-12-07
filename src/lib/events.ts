/**
 * Jubilee events as plain objects, and the pure logic that works on them
 * (status, next stop, stop numbers, journey progress). Safe to import from
 * client components: no database or file access here.
 */

import {
  addisInstant,
  ethiopianDateAt,
  gregorianToJdn,
  jdnToGregorian,
  toAddis,
  type EthiopianDate,
  type GregorianDate,
} from "./ethiopian-date";

export interface Speaker {
  /** e.g. "ፕሮፌሰር" */
  title: string;
  name: string;
  /** Path under /public, e.g. "/images/aba-hailegabriel.jpg" */
  photo: string | null;
}

/** A photo of a program's gallery, as the public pages use it. */
export interface GalleryItem {
  /** WebP, at most 1600 px on its longer side, e.g. /uploads/gallery/<slug>/<name>.webp */
  src: string;
  /** At most 400 px */
  thumb: string;
  width: number;
  height: number;
  caption: string | null;
}

/** A gallery photo as stored (GalleryPhoto row). */
export interface GalleryRecord {
  path: string;
  thumbPath: string;
  width: number;
  height: number;
  caption: string | null;
}

/** An event as the UI uses it. */
export interface JubileeEvent {
  slug: string;
  /**
   * 1-based stop number: the place of this program in date order among the published
   * programs (set by toJubileeEvents). Never read from the database's old "order" column.
   */
  order: number;
  title: string;
  shortTitle: string;
  /**
   * Real start instant (ms since epoch). 09:30 Addis is a placeholder unless startTimeConfirmed.
   * The countdown and every reminder count to it, also for a program of several days.
   */
  startsAt: number;
  /** Last day (Addis, Gregorian) of a program that runs over several days; null for one day. */
  endDate: GregorianDate | null;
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
  /** Short introduction on the program page */
  intro: string | null;
  /** "ይዘት": what happens at the program */
  content: string[];
  /** "ዓላማ": the program's goals */
  goals: string[];
  /** Livestream address (checked again before it is linked: src/lib/media-links.ts) */
  liveUrl: string | null;
  /** Recording address */
  recordingUrl: string | null;
  /** The gallery, in order (the map gets only the first few: see mapEvents) */
  photos: GalleryItem[];
  /** How many photos the gallery has in all */
  photoCount: number;
  /** "እገኛለሁ" count, only when the committee chose to show it publicly; otherwise null */
  rsvpCount: number | null;
}

/**
 * The stored shape of an event: a database row, or a record parsed from
 * reference/events.json. Flat speaker fields, as in the database.
 */
export interface EventRecord {
  slug: string;
  title: string;
  shortTitle: string;
  startsAt: Date | number;
  /** A DATE column: midnight UTC of the last day's Gregorian date. Null for a one-day program. */
  endDate: Date | null;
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
  /** Program page text; absent in reference/events.json (it lives in event-content.json). */
  intro?: string | null;
  content?: string[];
  goals?: string[];
  /** Absent in reference/events.json */
  liveUrl?: string | null;
  recordingUrl?: string | null;
  photos?: readonly GalleryRecord[];
  /** Set only when the count is shown publicly */
  rsvpCount?: number | null;
}

export type EventStatus = "past" | "live" | "next" | "upcoming";

/** How long after its start a one-day event counts as "live" (as in the prototype). */
export const LIVE_WINDOW_MS = 6 * 3_600_000;

/** A DATE column value (midnight UTC) → its calendar date. */
export function dateColumnToGregorian(d: Date): GregorianDate {
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** A calendar date → the value for a DATE column (midnight UTC). */
export function gregorianToDateColumn(d: GregorianDate): Date {
  return new Date(Date.UTC(d.year, d.month - 1, d.day));
}

/**
 * The last day of a program as stored, or null when it is a one-day program. An end date on
 * or before the start day (in Addis) also counts as one day.
 */
export function normaliseEndDate(startsAt: number, endDate: Date | GregorianDate | null): GregorianDate | null {
  if (!endDate) return null;
  const end = endDate instanceof Date ? dateColumnToGregorian(endDate) : endDate;
  return gregorianToJdn(end) > gregorianToJdn(toAddis(startsAt)) ? end : null;
}

/**
 * Convert one stored record to the UI shape. `order` (the stop number) depends on the other
 * programs; toJubileeEvents sets it. Single events (the bot's messages) never show it.
 */
export function toJubileeEvent(r: EventRecord, order = 0): JubileeEvent {
  const startsAt = typeof r.startsAt === "number" ? r.startsAt : r.startsAt.getTime();
  return {
    slug: r.slug,
    order,
    title: r.title,
    shortTitle: r.shortTitle,
    startsAt,
    endDate: normaliseEndDate(startsAt, r.endDate),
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
    intro: r.intro ?? null,
    content: [...(r.content ?? [])],
    goals: [...(r.goals ?? [])],
    liveUrl: r.liveUrl ?? null,
    recordingUrl: r.recordingUrl ?? null,
    photos: (r.photos ?? []).map((p) => ({ src: p.path, thumb: p.thumbPath, width: p.width, height: p.height, caption: p.caption })),
    photoCount: r.photos?.length ?? 0,
    rsvpCount: r.rsvpCount ?? null,
  };
}

/** Date order: start time, then slug, so two programs at the same moment keep a stable order. */
export function byDate<T extends { startsAt: number | Date; slug: string }>(a: T, b: T): number {
  return Number(a.startsAt) - Number(b.startsAt) || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
}

/**
 * The published programs, in date order, numbered 1, 2, 3… in that order. Pass only the
 * published ones: a new or moved program then lands in its place, and a cancelled one leaves no gap.
 */
export function toJubileeEvents(records: readonly EventRecord[]): JubileeEvent[] {
  return [...records].sort(byDate).map((r, i) => toJubileeEvent(r, i + 1));
}

/**
 * Stop numbers for a mixed list (the admin pages): the date order among the published
 * programs, by id. Unpublished programs have none.
 */
export function stopNumbers<T extends { id: number; slug: string; startsAt: number | Date; published: boolean }>(
  events: readonly T[],
): Map<number, number> {
  const published = events.filter((e) => e.published).sort(byDate);
  return new Map(published.map((e, i) => [e.id, i + 1]));
}

// ---------------------------------------------------------------------------
// Status

/** Whether a program runs over more than one day. */
export function isMultiDay(e: Pick<JubileeEvent, "endDate">): boolean {
  return e.endDate !== null;
}

/**
 * When a program stops being live: the end of its last day in Addis for a program of several
 * days, otherwise LIVE_WINDOW_MS after its start.
 */
export function eventEndsAt(e: Pick<JubileeEvent, "startsAt" | "endDate">): number {
  if (!e.endDate) return e.startsAt + LIVE_WINDOW_MS;
  return addisInstant(jdnToGregorian(gregorianToJdn(e.endDate) + 1));
}

/**
 * An event is over once it is no longer live: from midnight after its last day, or (one day)
 * once the live window has fully passed.
 */
function isOver(event: JubileeEvent, now: number): boolean {
  return event.endDate ? now >= eventEndsAt(event) : now > eventEndsAt(event);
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
 * - past: no longer live (eventEndsAt)
 * - live: started and not over: for a program of several days, all day on each of its days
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

/** Thumbnails a stop's popup shows; the program page has the whole gallery. */
export const MAP_THUMBS = 6;

/** The map's copy of the programs: only the first few gallery photos, to keep the page small. */
export function mapEvents(events: readonly JubileeEvent[]): JubileeEvent[] {
  return events.map((e) => (e.photos.length > MAP_THUMBS ? { ...e, photos: e.photos.slice(0, MAP_THUMBS) } : e));
}
