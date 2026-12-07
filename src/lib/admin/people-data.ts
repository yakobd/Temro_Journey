/**
 * Database reads for the subscriber, admin and message pages. Personal data is read only here
 * and only for these pages; Telegram ids leave this module only when the caller may see them
 * (owners). Nothing here exports or downloads the list.
 */

import "server-only";

import { io } from "next/cache";
import { getPrisma } from "../db";
import { byDate } from "../events";
import {
  audienceFromColumns,
  audienceLabel,
  countDeliveries,
  REPEAT_WINDOW_MS,
  type Audience,
  type DeliveryCounts,
} from "../broadcast";
import type { ReminderOffsetDays } from "../reminders";
import { parseActivity, personName, type Activity } from "./activity";
import type { AdminFlags } from "./permissions";

export const SUBSCRIBERS_PER_PAGE = 30;
export const ADMIN_CANDIDATES_SHOWN = 10;
const ACTIVITY_SHOWN = 20;
const BROADCASTS_SHOWN = 50;

/** A search as typed: trimmed, without a leading "@", at most 64 characters. */
export function normaliseQuery(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .replace(/^@+/, "")
    .slice(0, 64);
}

function searchWhere(q: string) {
  if (!q) return {};
  return {
    OR: [{ firstName: { contains: q, mode: "insensitive" as const } }, { username: { contains: q, mode: "insensitive" as const } }],
  };
}

export interface SubscriberRow {
  id: number;
  firstName: string;
  username: string | null;
  joinedAt: number;
  active: boolean;
  subscribedAll: boolean;
  /** Short titles of the programs chosen one by one, in date order */
  programs: string[];
  remindersReceived: number;
  /** Only for owners; null otherwise */
  telegramUserId: string | null;
}

/** "ለሁሉም መርሐግብሮች" or the programs chosen one by one. */
export function programsText(s: Pick<SubscriberRow, "subscribedAll" | "programs">): string {
  if (s.subscribedAll) return "ለሁሉም መርሐግብሮች";
  return s.programs.length ? s.programs.join("፣ ") : "ምንም መርሐግብር አልመረጡም";
}

const subscriberSelect = {
  id: true,
  telegramUserId: true,
  firstName: true,
  username: true,
  createdAt: true,
  active: true,
  subscribedAll: true,
  subscriptions: { select: { event: { select: { shortTitle: true, startsAt: true, slug: true } } } },
} as const;

type SelectedSubscriber = {
  id: number;
  telegramUserId: bigint;
  firstName: string;
  username: string | null;
  createdAt: Date;
  active: boolean;
  subscribedAll: boolean;
  subscriptions: { event: { shortTitle: string; startsAt: Date; slug: string } }[];
};

function toRow(s: SelectedSubscriber, reminders: number, showIds: boolean): SubscriberRow {
  return {
    id: s.id,
    firstName: s.firstName,
    username: s.username,
    joinedAt: s.createdAt.getTime(),
    active: s.active,
    subscribedAll: s.subscribedAll,
    programs: s.subscriptions
      .map((x) => x.event)
      .sort(byDate)
      .map((e) => e.shortTitle),
    remindersReceived: reminders,
    telegramUserId: showIds ? s.telegramUserId.toString() : null,
  };
}

async function reminderCounts(ids: number[]): Promise<Map<number, number>> {
  if (ids.length === 0) return new Map();
  const rows = await getPrisma().reminderLog.groupBy({ by: ["subscriberId"], where: { subscriberId: { in: ids } }, _count: { _all: true } });
  return new Map(rows.map((r) => [r.subscriberId, r._count._all]));
}

/** One page of subscribers matching a name or @username, newest first. */
export async function searchSubscribers(
  q: string,
  page: number,
  showIds: boolean,
): Promise<{ rows: SubscriberRow[]; total: number; page: number; pages: number }> {
  const db = getPrisma();
  const where = searchWhere(q);
  const total = await db.subscriber.count({ where });
  const pages = Math.max(1, Math.ceil(total / SUBSCRIBERS_PER_PAGE));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const found = await db.subscriber.findMany({
    where,
    select: subscriberSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (current - 1) * SUBSCRIBERS_PER_PAGE,
    take: SUBSCRIBERS_PER_PAGE,
  });
  const counts = await reminderCounts(found.map((s) => s.id));
  return { rows: found.map((s) => toRow(s, counts.get(s.id) ?? 0, showIds)), total, page: current, pages };
}

export interface SubscriberDetail extends SubscriberRow {
  reminders: { shortTitle: string; offsetDays: ReminderOffsetDays; sentAt: number }[];
  messagesReceived: number;
  /** "owner", "admin" or null, so an owner can make them an admin from here */
  adminRole: "owner" | "admin" | null;
}

export async function subscriberDetail(id: number, showIds: boolean, ownerIds: readonly number[]): Promise<SubscriberDetail | null> {
  const db = getPrisma();
  const s = await db.subscriber.findUnique({ where: { id }, select: subscriberSelect });
  if (!s) return null;
  const [logs, messagesReceived, admin] = await Promise.all([
    db.reminderLog.findMany({
      where: { subscriberId: id },
      select: { offsetDays: true, sentAt: true, event: { select: { shortTitle: true } } },
      orderBy: { sentAt: "desc" },
    }),
    db.broadcastDelivery.count({ where: { subscriberId: id, status: "sent" } }),
    db.adminUser.findUnique({ where: { telegramUserId: s.telegramUserId }, select: { id: true } }),
  ]);
  const isOwner = ownerIds.includes(Number(s.telegramUserId));
  return {
    ...toRow(s, logs.length, showIds),
    reminders: logs.map((l) => ({ shortTitle: l.event.shortTitle, offsetDays: l.offsetDays as ReminderOffsetDays, sentAt: l.sentAt.getTime() })),
    messagesReceived,
    adminRole: isOwner ? "owner" : admin ? "admin" : null,
  };
}

// ---------------------------------------------------------------------------
// Admins

export interface ActivityEntry {
  id: number;
  adminName: string;
  createdAt: number;
  activity: Activity;
}

async function activity(subject: "admins" | "messages" | "settings" | ("messages" | "settings")[]): Promise<ActivityEntry[]> {
  const where = Array.isArray(subject) ? { subject: { in: subject } } : { subject };
  const rows = await getPrisma().adminAudit.findMany({ where, orderBy: { createdAt: "desc" }, take: ACTIVITY_SHOWN });
  return rows.flatMap((r) => {
    const a = parseActivity(r.changes);
    return a ? [{ id: r.id, adminName: r.adminName, createdAt: r.createdAt.getTime(), activity: a }] : [];
  });
}

export interface OwnerRow {
  /** Telegram name if they have pressed START in the bot, else null */
  name: string | null;
  telegramUserId: string;
}

export interface AdminRow extends AdminFlags {
  id: number;
  name: string;
  telegramUserId: string;
  addedByName: string;
  createdAt: number;
}

export interface AdminCandidate {
  subscriberId: number;
  name: string;
  joinedAt: number;
  active: boolean;
}

/** The admins page (owners only): owners, admins, people to add, and the latest changes. */
export async function adminsPage(
  ownerIds: readonly number[],
  q: string,
): Promise<{ owners: OwnerRow[]; admins: AdminRow[]; candidates: AdminCandidate[] | null; activity: ActivityEntry[] }> {
  const db = getPrisma();
  const [admins, ownerSubs, log] = await Promise.all([
    db.adminUser.findMany({ orderBy: { createdAt: "asc" } }),
    db.subscriber.findMany({
      where: { telegramUserId: { in: ownerIds.map((id) => BigInt(id)) } },
      select: { telegramUserId: true, firstName: true, username: true },
    }),
    activity("admins"),
  ]);
  const owners = ownerIds.map((id) => {
    const s = ownerSubs.find((x) => Number(x.telegramUserId) === id);
    return { name: s ? personName(s) : null, telegramUserId: String(id) };
  });

  let candidates: AdminCandidate[] | null = null;
  if (q) {
    // Anyone who pressed START (a subscriber row), except people who are admins already.
    const taken = [...ownerIds.map((id) => BigInt(id)), ...admins.map((a) => a.telegramUserId)];
    const found = await db.subscriber.findMany({
      where: { ...searchWhere(q), telegramUserId: { notIn: taken } },
      select: { id: true, firstName: true, username: true, createdAt: true, active: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: ADMIN_CANDIDATES_SHOWN,
    });
    candidates = found.map((s) => ({ subscriberId: s.id, name: personName(s), joinedAt: s.createdAt.getTime(), active: s.active }));
  }

  return {
    owners,
    admins: admins.map((a) => ({
      id: a.id,
      name: personName(a),
      telegramUserId: a.telegramUserId.toString(),
      canEditPrograms: a.canEditPrograms,
      canSendMessages: a.canSendMessages,
      receivesSummaries: a.receivesSummaries,
      addedByName: a.addedByName,
      createdAt: a.createdAt.getTime(),
    })),
    candidates,
    activity: log,
  };
}

// ---------------------------------------------------------------------------
// Messages

export interface BroadcastRow {
  id: number;
  text: string;
  audienceText: string;
  buttonText: string | null;
  status: string;
  plannedCount: number;
  counts: DeliveryCounts;
  createdByName: string;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
  cancelledAt: number | null;
  cancelledByName: string | null;
}

export async function messagesPage(): Promise<{ now: number; broadcasts: BroadcastRow[]; activity: ActivityEntry[] }> {
  const db = getPrisma();
  const [rows, log] = await Promise.all([
    db.broadcast.findMany({
      orderBy: { createdAt: "desc" },
      take: BROADCASTS_SHOWN,
      include: {
        audienceEvent: { select: { shortTitle: true } },
        audienceSubscriber: { select: { firstName: true, username: true } },
        buttonEvent: { select: { shortTitle: true } },
      },
    }),
    activity("messages"),
  ]);
  const grouped =
    rows.length === 0
      ? []
      : await db.broadcastDelivery.groupBy({
          by: ["broadcastId", "status"],
          where: { broadcastId: { in: rows.map((r) => r.id) } },
          _count: { _all: true },
        });
  await io();
  return {
    now: Date.now(),
    broadcasts: rows.map((r) => ({
      id: r.id,
      text: r.text,
      audienceText: audienceLabel(audienceFromColumns(r), {
        eventShortTitle: r.audienceEvent?.shortTitle,
        personName: r.audienceSubscriber ? personName(r.audienceSubscriber) : null,
      }),
      buttonText: r.button === "map" ? "ካርታው" : r.button === "event" ? (r.buttonEvent?.shortTitle ?? null) : null,
      status: r.status,
      plannedCount: r.plannedCount,
      counts: countDeliveries(grouped.filter((g) => g.broadcastId === r.id).map((g) => ({ status: g.status, count: g._count._all }))),
      createdByName: r.createdByName,
      createdAt: r.createdAt.getTime(),
      startedAt: r.startedAt?.getTime() ?? null,
      finishedAt: r.finishedAt?.getTime() ?? null,
      cancelledAt: r.cancelledAt?.getTime() ?? null,
      cancelledByName: r.cancelledByName,
    })),
    activity: log,
  };
}

export interface ComposeEvent {
  id: number;
  slug: string;
  shortTitle: string;
  published: boolean;
  /** Active subscribers who would get a message to this program's audience */
  count: number;
}

export interface ComposeContext {
  now: number;
  allCount: number;
  events: ComposeEvent[];
  person: { id: number; name: string; active: boolean } | null;
  /** Messages queued or sent in the last seven days, for the repeat warning */
  recent: { audience: Audience | null; createdAt: number }[];
}

/** Everything the compose form needs to count recipients and warn, without another request. */
export async function composeContext(personId: number | null): Promise<ComposeContext> {
  await io();
  const now = Date.now();
  const db = getPrisma();
  const [events, allCount, allPrograms, chosenOutsideAll, person, recent] = await Promise.all([
    db.event.findMany({ select: { id: true, slug: true, shortTitle: true, published: true, startsAt: true }, orderBy: [{ startsAt: "asc" }, { slug: "asc" }] }),
    db.subscriber.count({ where: { active: true } }),
    db.subscriber.count({ where: { active: true, subscribedAll: true } }),
    // Chosen one by one and not under "all", so nobody is counted twice.
    db.subscription.groupBy({ by: ["eventId"], where: { subscriber: { active: true, subscribedAll: false } }, _count: { _all: true } }),
    personId ? db.subscriber.findUnique({ where: { id: personId }, select: { id: true, firstName: true, username: true, active: true } }) : null,
    db.broadcast.findMany({
      where: { status: { not: "cancelled" }, createdAt: { gt: new Date(now - REPEAT_WINDOW_MS) } },
      select: { audience: true, audienceEventId: true, audienceSubscriberId: true, createdAt: true },
    }),
  ]);
  return {
    now,
    allCount,
    events: events.map((e) => ({
      id: e.id,
      slug: e.slug,
      shortTitle: e.shortTitle,
      published: e.published,
      count: allPrograms + (chosenOutsideAll.find((c) => c.eventId === e.id)?._count._all ?? 0),
    })),
    person: person ? { id: person.id, name: personName(person), active: person.active } : null,
    recent: recent.map((r) => ({ audience: audienceFromColumns(r), createdAt: r.createdAt.getTime() })),
  };
}

// ---------------------------------------------------------------------------
// Inbox

/** Open messages are all shown; of the done ones, the latest this many. */
export const DONE_INBOX_SHOWN = 30;

export interface InboxRow {
  id: number;
  text: string;
  createdAt: number;
  doneAt: number | null;
  doneByName: string | null;
  subscriberId: number;
  /** "አበበ (@abebe)" */
  from: string;
  replies: { id: number; text: string; status: string; createdByName: string; createdAt: number; sentAt: number | null }[];
}

export interface InboxPage {
  now: number;
  enabled: boolean;
  /** Who last turned it on or off */
  updatedByName: string | null;
  open: InboxRow[];
  done: InboxRow[];
  activity: ActivityEntry[];
}

export async function inboxPage(): Promise<InboxPage> {
  const db = getPrisma();
  const include = {
    subscriber: { select: { id: true, firstName: true, username: true } },
    replies: { orderBy: { createdAt: "asc" as const } },
  };
  const [setting, open, done, log] = await Promise.all([
    db.appSetting.findUnique({ where: { id: 1 } }),
    db.inboxMessage.findMany({ where: { doneAt: null }, orderBy: { createdAt: "asc" }, include }),
    db.inboxMessage.findMany({ where: { doneAt: { not: null } }, orderBy: { doneAt: "desc" }, take: DONE_INBOX_SHOWN, include }),
    activity(["messages", "settings"]),
  ]);
  await io();
  const row = (m: (typeof open)[number]): InboxRow => ({
    id: m.id,
    text: m.text,
    createdAt: m.createdAt.getTime(),
    doneAt: m.doneAt?.getTime() ?? null,
    doneByName: m.doneByName,
    subscriberId: m.subscriber.id,
    from: personName(m.subscriber),
    replies: m.replies.map((r) => ({
      id: r.id,
      text: r.text,
      status: r.status,
      createdByName: r.createdByName,
      createdAt: r.createdAt.getTime(),
      sentAt: r.sentAt?.getTime() ?? null,
    })),
  });
  return {
    now: Date.now(),
    enabled: setting?.inboxEnabled ?? false,
    updatedByName: setting?.updatedByName ?? null,
    open: open.map(row),
    done: done.map(row),
    activity: log.filter((e) => e.activity.kind === "inboxReplied" || e.activity.kind === "inboxSetting"),
  };
}
