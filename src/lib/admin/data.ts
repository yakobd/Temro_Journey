/** Database reads for the admin pages. Counts only on the stats page: no personal data. */

import "server-only";

import { io } from "next/cache";
import type { Event } from "../../generated/prisma/client";
import { getPrisma } from "../db";
import { dateColumnToGregorian, stopNumbers } from "../events";
import { addisDayKey, dayColumn } from "../visits";
import { lastDays } from "./chart-scale";
import { ETHIOPIAN_MONTHS, type MonthTheme } from "../month-themes";
import { addisInstant, ethiopianDateAt } from "../ethiopian-date";
import { REMINDER_OFFSETS_DAYS, reminderSchedule, type ReminderOffsetDays } from "../reminders";
import type { AuditChange } from "./event-form";

/**
 * Every program, published or not, in date order, with its stop number (published ones only),
 * how many said "እገኛለሁ" and how many gallery photos it has.
 */
export async function allEvents(): Promise<{ event: Event; stop: number | null; rsvps: number; photos: number }[]> {
  const rows = await getPrisma().event.findMany({
    orderBy: [{ startsAt: "asc" }, { slug: "asc" }],
    include: { _count: { select: { rsvps: true, photos: true } } },
  });
  const stops = stopNumbers(rows);
  return rows.map(({ _count, ...event }) => ({ event, stop: stops.get(event.id) ?? null, rsvps: _count.rsvps, photos: _count.photos }));
}

export interface AuditEntry {
  id: number;
  /** For entries about a month theme: the month (1–13) */
  month?: number | null;
  adminName: string;
  createdAt: number;
  changes: AuditChange[];
}

export interface GalleryPhotoForEdit {
  id: number;
  path: string;
  thumbPath: string;
  width: number;
  height: number;
  caption: string | null;
  uploadedByName: string;
  createdAt: number;
}

export interface EventForEdit {
  event: Event;
  /** How many said "እገኛለሁ" */
  rsvps: number;
  /** The gallery, in order */
  photos: GalleryPhotoForEdit[];
  /** Its stop number on the map (date order among the published programs); null if not published */
  stop: number | null;
  remindersSent: number;
  audits: AuditEntry[];
  /** When this was read (for the form's "date has passed" warning) */
  now: number;
}

export const AUDIT_ENTRIES_SHOWN = 10;

/** What the new-program form needs: the request time, for its "date is past" warning. */
export async function newEventContext(): Promise<{ now: number }> {
  await io();
  return { now: Date.now() };
}

export async function eventForEdit(slug: string): Promise<EventForEdit | null> {
  const db = getPrisma();
  const event = await db.event.findUnique({ where: { slug } });
  if (!event) return null;
  const [remindersSent, all, audits, rsvps, photos] = await Promise.all([
    db.reminderLog.count({ where: { eventId: event.id } }),
    db.event.findMany({ select: { id: true, slug: true, startsAt: true, published: true } }),
    db.adminAudit.findMany({ where: { eventId: event.id }, orderBy: { createdAt: "desc" }, take: AUDIT_ENTRIES_SHOWN }),
    db.rsvp.count({ where: { eventId: event.id } }),
    db.galleryPhoto.findMany({ where: { eventId: event.id }, orderBy: [{ position: "asc" }, { id: "asc" }] }),
  ]);
  await io();
  return {
    event,
    rsvps,
    photos: photos.map((p) => ({
      id: p.id,
      path: p.path,
      thumbPath: p.thumbPath,
      width: p.width,
      height: p.height,
      caption: p.caption,
      uploadedByName: p.uploadedByName,
      createdAt: p.createdAt.getTime(),
    })),
    stop: stopNumbers(all).get(event.id) ?? null,
    now: Date.now(),
    remindersSent,
    audits: audits.map((a) => ({
      id: a.id,
      adminName: a.adminName,
      createdAt: a.createdAt.getTime(),
      changes: a.changes as unknown as AuditChange[],
    })),
  };
}

export interface ProgramStats {
  slug: string;
  /** Stop number (date order among the published programs); null if not published */
  stop: number | null;
  shortTitle: string;
  startsAt: number;
  endDate: Date | null;
  published: boolean;
  /** Active subscribers who chose this program by itself */
  chosen: number;
  /** Active subscribers who get its reminders (chosen it, or "all") */
  reach: number;
  sent: Record<ReminderOffsetDays, number>;
  /** Said "እገኛለሁ" */
  rsvps: number;
}

export interface Stats {
  now: number;
  activeSubscribers: number;
  allSubscribers: number;
  stoppedSubscribers: number;
  programs: ProgramStats[];
  nextSend: { at: number; shortTitle: string; offsetDays: ReminderOffsetDays } | null;
}

export async function stats(at?: number): Promise<Stats> {
  await io();
  const now = at ?? Date.now();
  const db = getPrisma();
  const [events, activeSubscribers, allSubscribers, stoppedSubscribers, chosen, sent, rsvps] = await Promise.all([
    db.event.findMany({ orderBy: [{ startsAt: "asc" }, { slug: "asc" }] }),
    db.subscriber.count({ where: { active: true } }),
    db.subscriber.count({ where: { active: true, subscribedAll: true } }),
    db.subscriber.count({ where: { active: false } }),
    db.subscription.groupBy({ by: ["eventId"], where: { subscriber: { active: true } }, _count: { _all: true } }),
    db.reminderLog.groupBy({ by: ["eventId", "offsetDays"], _count: { _all: true } }),
    db.rsvp.groupBy({ by: ["eventId"], _count: { _all: true } }),
  ]);
  // Chosen individually but not under "all", so reach counts each person once.
  const chosenOutsideAll = await db.subscription.groupBy({
    by: ["eventId"],
    where: { subscriber: { active: true, subscribedAll: false } },
    _count: { _all: true },
  });

  const countFor = (rows: { eventId: number; _count: { _all: number } }[], id: number) =>
    rows.find((r) => r.eventId === id)?._count._all ?? 0;

  const stops = stopNumbers(events);
  const programs = events.map((e) => {
    const perOffset = Object.fromEntries(REMINDER_OFFSETS_DAYS.map((o) => [o, 0])) as Record<ReminderOffsetDays, number>;
    for (const row of sent) if (row.eventId === e.id) perOffset[row.offsetDays as ReminderOffsetDays] = row._count._all;
    return {
      slug: e.slug,
      stop: stops.get(e.id) ?? null,
      shortTitle: e.shortTitle,
      startsAt: e.startsAt.getTime(),
      endDate: e.endDate,
      published: e.published,
      chosen: countFor(chosen, e.id),
      reach: e.published ? allSubscribers + countFor(chosenOutsideAll, e.id) : 0,
      sent: perOffset,
      rsvps: countFor(rsvps, e.id),
    };
  });

  const nextSend =
    events
      .filter((e) => e.published)
      .flatMap((e) =>
        reminderSchedule({ startsAt: e.startsAt.getTime() })
          .filter((r) => r.at > now)
          .map((r) => ({ at: r.at, shortTitle: e.shortTitle, offsetDays: r.offsetDays })),
      )
      .sort((a, b) => a.at - b.at)[0] ?? null;

  return { now, activeSubscribers, allSubscribers, stoppedSubscribers, programs, nextSend };
}

export interface MonthForEdit {
  month: number;
  theme: MonthTheme | null;
  /** updatedAt of the stored theme, "" if it was never saved (sent back to catch a conflicting edit) */
  version: string;
  /** Programs whose (first) day is in this month, in date order */
  programs: { shortTitle: string; published: boolean }[];
}

/** Every Ethiopian month with its theme and programs, and the latest month theme edits. */
export async function monthsForEdit(): Promise<{ months: MonthForEdit[]; audits: AuditEntry[] }> {
  const db = getPrisma();
  const [themes, events, audits] = await Promise.all([
    db.monthTheme.findMany(),
    db.event.findMany({ select: { shortTitle: true, startsAt: true, published: true }, orderBy: [{ startsAt: "asc" }, { slug: "asc" }] }),
    db.adminAudit.findMany({ where: { month: { not: null } }, orderBy: { createdAt: "desc" }, take: AUDIT_ENTRIES_SHOWN }),
  ]);
  await io();
  const months = ETHIOPIAN_MONTHS.map((month) => {
    const row = themes.find((t) => t.month === month);
    return {
      month,
      theme: row ? { name: row.name, purpose: row.purpose } : null,
      version: row?.updatedAt.toISOString() ?? "",
      programs: events
        .filter((e) => ethiopianDateAt(e.startsAt.getTime()).month === month)
        .map((e) => ({ shortTitle: e.shortTitle, published: e.published })),
    };
  });
  return {
    months,
    audits: audits.map((a) => ({
      id: a.id,
      month: a.month,
      adminName: a.adminName,
      createdAt: a.createdAt.getTime(),
      changes: a.changes as unknown as AuditChange[],
    })),
  };
}

// ---------------------------------------------------------------------------
// Visits and subscriber growth (counts only; src/lib/visits.ts says what is counted)

export const STATS_DAYS = 30;

export interface DayCount {
  key: string;
  /** Noon of the day (Addis), for its Ethiopian date label */
  noon: number;
  views: number;
  uniques: number;
  telegramViews: number;
  /** Subscribers who joined that day (and are still subscribers: /forget removes people) */
  joined: number;
  /** Subscribers at the end of the day */
  totalSubscribers: number;
}

export interface VisitStats {
  days: DayCount[];
  /** Views over the 30 days */
  views: number;
  telegramViews: number;
  /** Map page views over the 30 days */
  mapViews: number;
  /** Program pages by views over the 30 days, most first */
  topPrograms: { slug: string; shortTitle: string; views: number }[];
}

export async function visitStats(at?: number): Promise<VisitStats> {
  await io();
  const now = at ?? Date.now();
  const days = lastDays(now, STATS_DAYS);
  const from = dayColumn(days[0].key);
  const firstInstant = addisInstant(dateColumnToGregorian(from));
  const db = getPrisma();
  const [daily, pages, joined, before, events] = await Promise.all([
    db.dailyVisit.findMany({ where: { day: { gte: from } } }),
    db.dailyPageView.groupBy({ by: ["path"], where: { day: { gte: from } }, _sum: { views: true } }),
    db.subscriber.findMany({ where: { createdAt: { gte: new Date(firstInstant) } }, select: { createdAt: true } }),
    db.subscriber.count({ where: { createdAt: { lt: new Date(firstInstant) } } }),
    db.event.findMany({ select: { slug: true, shortTitle: true } }),
  ]);
  const byDay = new Map(daily.map((d) => [d.day.toISOString().slice(0, 10), d]));
  const joinedByDay = new Map<string, number>();
  for (const s of joined) {
    const key = addisDayKey(s.createdAt.getTime());
    joinedByDay.set(key, (joinedByDay.get(key) ?? 0) + 1);
  }
  let running = before;
  const series = days.map(({ key, noon }) => {
    const d = byDay.get(key);
    const j = joinedByDay.get(key) ?? 0;
    running += j;
    return { key, noon, views: d?.views ?? 0, uniques: d?.uniques ?? 0, telegramViews: d?.telegramViews ?? 0, joined: j, totalSubscribers: running };
  });
  const titles = new Map(events.map((e) => [e.slug, e.shortTitle]));
  const topPrograms = pages
    .flatMap((p) => {
      const slug = p.path.startsWith("/events/") ? p.path.slice("/events/".length) : null;
      const title = slug ? titles.get(slug) : undefined;
      return slug && title ? [{ slug, shortTitle: title, views: p._sum.views ?? 0 }] : [];
    })
    .sort((a, b) => b.views - a.views || a.shortTitle.localeCompare(b.shortTitle))
    .slice(0, 10);
  return {
    days: series,
    views: series.reduce((a, d) => a + d.views, 0),
    telegramViews: series.reduce((a, d) => a + d.telegramViews, 0),
    mapViews: pages.find((p) => p.path === "/")?._sum.views ?? 0,
    topPrograms,
  };
}
