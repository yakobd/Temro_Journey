/**
 * reference/events.json: the original source of the programs, kept in step with
 * production's schedule. Used only by the database seed, the offline fallback and tests.
 * The app itself reads events from the database; production's schedule is changed on the
 * admin page, never by running the seed.
 */

import rawFile from "../../reference/events.json";
import { addisInstant, ethiopianToGregorian, gregorianToJdn, parseIsoDate, type GregorianDate } from "./ethiopian-date";
import { gregorianToDateColumn, toJubileeEvents, type EventRecord, type JubileeEvent } from "./events";

interface RawEc {
  year: number;
  month: number;
  monthName?: string;
  day: number;
}

interface RawEvent {
  slug: string;
  title: string;
  shortTitle: string;
  ec: RawEc;
  date: string;
  /** Last day of a program of several days (Gregorian), with its Ethiopian date in ecEnd. */
  endDate?: string;
  ecEnd?: RawEc;
  startTime: string;
  startTimeConfirmed: boolean;
  timeLabel?: string | null;
  venue?: string | null;
  isFinale?: boolean;
  topic?: string;
  topicSubtitle?: string;
  speaker?: { title: string; name: string; photo?: string | null };
  parts?: string[];
  /** false: cancelled (kept, never deleted, so its subscriptions and logs stay). Default true. */
  published?: boolean;
  note?: string;
}

export interface RawEventsFile {
  events: RawEvent[];
}

/** An event as written to the database by the seed. */
export interface EventSeed extends EventRecord {
  startsAt: Date;
  /** As written in events.json; undefined when the file does not say (then: published). */
  published: boolean | undefined;
  note: string | null;
}

function sameDate(a: GregorianDate, b: GregorianDate): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

function parseEvent(raw: RawEvent): EventSeed {
  const greg = parseIsoDate(raw.date);
  if (!sameDate(ethiopianToGregorian(raw.ec), greg)) {
    throw new Error(`events.json: "${raw.slug}" Ethiopian date does not match ${raw.date}`);
  }
  let endDate: GregorianDate | null = null;
  if (raw.endDate !== undefined) {
    endDate = parseIsoDate(raw.endDate);
    if (!raw.ecEnd || !sameDate(ethiopianToGregorian(raw.ecEnd), endDate)) {
      throw new Error(`events.json: "${raw.slug}" ecEnd does not match endDate ${raw.endDate}`);
    }
    if (gregorianToJdn(endDate) <= gregorianToJdn(greg)) {
      throw new Error(`events.json: "${raw.slug}" endDate must be after date`);
    }
  }
  const time = /^(\d{2}):(\d{2})$/.exec(raw.startTime);
  if (!time) throw new Error(`events.json: "${raw.slug}" startTime must be HH:MM`);

  return {
    slug: raw.slug,
    title: raw.title,
    shortTitle: raw.shortTitle,
    startsAt: new Date(addisInstant(greg, Number(time[1]), Number(time[2]))),
    endDate: endDate && gregorianToDateColumn(endDate),
    startTimeConfirmed: raw.startTimeConfirmed,
    timeLabel: raw.timeLabel ?? null,
    venue: raw.venue ?? null,
    topic: raw.topic ?? null,
    topicSubtitle: raw.topicSubtitle ?? null,
    speakerTitle: raw.speaker?.title ?? null,
    speakerName: raw.speaker?.name ?? null,
    speakerPhoto: raw.speaker?.photo ?? null,
    parts: raw.parts ?? [],
    isFinale: raw.isFinale ?? false,
    published: raw.published,
    note: raw.note ?? null,
  };
}

/** Parse and validate an events file. Throws on a date that does not match its Ethiopian date. */
export function parseEventsFile(file: RawEventsFile): EventSeed[] {
  const seeds = file.events.map(parseEvent);
  const slugs = new Set(seeds.map((s) => s.slug));
  if (slugs.size !== seeds.length) throw new Error("events.json: duplicate slug");
  return seeds;
}

export const EVENT_SEEDS: readonly EventSeed[] = parseEventsFile(rawFile as RawEventsFile);

/** The published events from events.json in the UI shape, in date order and numbered. */
export function eventsFromJson(): JubileeEvent[] {
  return toJubileeEvents(EVENT_SEEDS.filter((s) => s.published !== false));
}

/** What the seed creates for an event that is not in the database yet. */
export function seedCreateData(seed: EventSeed) {
  // Gallery, links and counts never come from events.json.
  const { photos, rsvpCount, ...columns } = seed;
  void photos;
  void rsvpCount;
  return { ...columns, published: seed.published ?? true };
}

/**
 * Fields the seed writes when an event already exists. events.json owns the
 * core fields; optional details are only written when events.json has a value,
 * so details added later in the database are not wiped by a re-seed.
 * `published` is written only when events.json states it (e.g. a cancelled
 * program's "published": false); timestamps are never touched.
 */
export function seedUpdateData(seed: EventSeed) {
  const optional = {
    timeLabel: seed.timeLabel,
    venue: seed.venue,
    topic: seed.topic,
    topicSubtitle: seed.topicSubtitle,
    speakerTitle: seed.speakerTitle,
    speakerName: seed.speakerName,
    speakerPhoto: seed.speakerPhoto,
    note: seed.note,
  };
  const present = Object.fromEntries(Object.entries(optional).filter(([, v]) => v !== null)) as Partial<
    typeof optional
  >;
  return {
    title: seed.title,
    shortTitle: seed.shortTitle,
    startsAt: seed.startsAt,
    endDate: seed.endDate,
    startTimeConfirmed: seed.startTimeConfirmed,
    parts: seed.parts,
    isFinale: seed.isFinale,
    ...present,
    ...(seed.published === undefined ? {} : { published: seed.published }),
  };
}
