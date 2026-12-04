/**
 * reference/events.json: the original source of the 14 programs.
 * Used only by the database seed, the offline fallback and tests.
 * The app itself reads events from the database.
 */

import rawFile from "../../reference/events.json";
import { addisInstant, ethiopianToGregorian, parseIsoDate, weekdayOf } from "./ethiopian-date";
import { toJubileeEvents, type EventRecord, type JubileeEvent } from "./events";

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
  note?: string;
}

export interface RawEventsFile {
  events: RawEvent[];
}

/** An event as written to the database by the seed. */
export interface EventSeed extends EventRecord {
  startsAt: Date;
  note: string | null;
}

function parseEvent(raw: RawEvent): EventSeed {
  const greg = parseIsoDate(raw.date);
  const fromEc = ethiopianToGregorian(raw.ec);
  if (fromEc.year !== greg.year || fromEc.month !== greg.month || fromEc.day !== greg.day) {
    throw new Error(`events.json: "${raw.slug}" Ethiopian date does not match ${raw.date}`);
  }
  if (weekdayOf(greg) !== 0) throw new Error(`events.json: "${raw.slug}" (${raw.date}) is not a Sunday`);
  const time = /^(\d{2}):(\d{2})$/.exec(raw.startTime);
  if (!time) throw new Error(`events.json: "${raw.slug}" startTime must be HH:MM`);

  return {
    slug: raw.slug,
    order: raw.order,
    title: raw.title,
    shortTitle: raw.shortTitle,
    startsAt: new Date(addisInstant(greg, Number(time[1]), Number(time[2]))),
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
    note: raw.note ?? null,
  };
}

/** Parse and validate an events file. Throws on a date that is wrong or not a Sunday. */
export function parseEventsFile(file: RawEventsFile): EventSeed[] {
  const seeds = file.events.map(parseEvent);
  const slugs = new Set(seeds.map((s) => s.slug));
  if (slugs.size !== seeds.length) throw new Error("events.json: duplicate slug");
  return seeds;
}

// TODO(open question): program 1's day (ኅዳር ፲፫) was read from a blurry flyer; confirm with the committee.
// TODO(open question): the flyer lists programs 8 and 9 in a different order than by date; we order by date.
export const EVENT_SEEDS: readonly EventSeed[] = parseEventsFile(rawFile as RawEventsFile);

/** The events from events.json in the UI shape, sorted by start time. */
export function eventsFromJson(): JubileeEvent[] {
  return toJubileeEvents(EVENT_SEEDS);
}

/**
 * Fields the seed writes when an event already exists. events.json owns the
 * core fields; optional details are only written when events.json has a value,
 * so details added later in the database are not wiped by a re-seed.
 * `published` and timestamps are never touched.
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
    order: seed.order,
    title: seed.title,
    shortTitle: seed.shortTitle,
    startsAt: seed.startsAt,
    startTimeConfirmed: seed.startTimeConfirmed,
    parts: seed.parts,
    isFinale: seed.isFinale,
    ...present,
  };
}
