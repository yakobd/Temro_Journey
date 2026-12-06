/** Database reads for the admin pages. Counts only on the stats page: no personal data. */

import "server-only";

import { io } from "next/cache";
import type { Event } from "../../generated/prisma/client";
import { getPrisma } from "../db";
import { stopNumbers } from "../events";
import { REMINDER_OFFSETS_DAYS, reminderSchedule, type ReminderOffsetDays } from "../reminders";
import type { AuditChange } from "./event-form";

/** Every program, published or not, in date order, with its stop number (published ones only). */
export async function allEvents(): Promise<{ event: Event; stop: number | null }[]> {
  const events = await getPrisma().event.findMany({ orderBy: [{ startsAt: "asc" }, { slug: "asc" }] });
  const stops = stopNumbers(events);
  return events.map((event) => ({ event, stop: stops.get(event.id) ?? null }));
}

export interface AuditEntry {
  id: number;
  adminName: string;
  createdAt: number;
  changes: AuditChange[];
}

export interface EventForEdit {
  event: Event;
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
  const [remindersSent, all, audits] = await Promise.all([
    db.reminderLog.count({ where: { eventId: event.id } }),
    db.event.findMany({ select: { id: true, slug: true, startsAt: true, published: true } }),
    db.adminAudit.findMany({ where: { eventId: event.id }, orderBy: { createdAt: "desc" }, take: AUDIT_ENTRIES_SHOWN }),
  ]);
  await io();
  return {
    event,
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
  const [events, activeSubscribers, allSubscribers, stoppedSubscribers, chosen, sent] = await Promise.all([
    db.event.findMany({ orderBy: [{ startsAt: "asc" }, { slug: "asc" }] }),
    db.subscriber.count({ where: { active: true } }),
    db.subscriber.count({ where: { active: true, subscribedAll: true } }),
    db.subscriber.count({ where: { active: false } }),
    db.subscription.groupBy({ by: ["eventId"], where: { subscriber: { active: true } }, _count: { _all: true } }),
    db.reminderLog.groupBy({ by: ["eventId", "offsetDays"], _count: { _all: true } }),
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
