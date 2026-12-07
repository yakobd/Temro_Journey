/**
 * Database access for the bot. Uses the same Prisma client setup as the web
 * app (src/lib/db.ts). Only what Telegram gives us that reminders need is
 * stored: user id, chat id, first name and username.
 */

import type { Event, PrismaClient, Subscriber } from "../src/generated/prisma/client";
import { toJubileeEvent, type JubileeEvent } from "../src/lib/events";
import type { Selection } from "./picker";

export type BotEvent = JubileeEvent & { id: number };

export interface TelegramUser {
  id: number;
  chatId: number;
  firstName: string;
  username?: string;
}

function toBotEvent(row: Event): BotEvent {
  return { ...toJubileeEvent(row), id: row.id };
}

// ---------------------------------------------------------------------------
// Events

/** Every published program in date order, numbered as on the map. */
export async function publishedEvents(db: PrismaClient): Promise<BotEvent[]> {
  const rows = await db.event.findMany({ where: { published: true }, orderBy: [{ startsAt: "asc" }, { slug: "asc" }] });
  return rows.map((row, i) => ({ ...toJubileeEvent(row, i + 1), id: row.id }));
}

/** Published programs that have not started yet (the ones worth reminding about). */
export function upcomingOf<T extends { startsAt: number }>(events: readonly T[], now: number): T[] {
  return events.filter((e) => e.startsAt > now);
}

export async function publishedEventById(db: PrismaClient, id: number): Promise<BotEvent | null> {
  const row = await db.event.findFirst({ where: { id, published: true } });
  return row ? toBotEvent(row) : null;
}

export async function publishedEventBySlug(db: PrismaClient, slug: string): Promise<BotEvent | null> {
  const row = await db.event.findFirst({ where: { slug, published: true } });
  return row ? toBotEvent(row) : null;
}

// ---------------------------------------------------------------------------
// Subscribers

/** Create or refresh the subscriber. `activate` turns reminders back on (after /stop). */
export async function upsertSubscriber(db: PrismaClient, user: TelegramUser, activate: boolean): Promise<Subscriber> {
  const telegramUserId = BigInt(user.id);
  const profile = { chatId: BigInt(user.chatId), firstName: user.firstName, username: user.username ?? null };
  return db.subscriber.upsert({
    where: { telegramUserId },
    create: { telegramUserId, ...profile, active: true },
    update: activate ? { ...profile, active: true } : profile,
  });
}

/**
 * The sender of an inbox message. Someone without a row (they used /forget, then wrote) is
 * stored with reminders off: writing to the committee never signs anyone up.
 */
export async function inboxSender(db: PrismaClient, user: TelegramUser): Promise<Subscriber> {
  const telegramUserId = BigInt(user.id);
  const profile = { chatId: BigInt(user.chatId), firstName: user.firstName, username: user.username ?? null };
  return db.subscriber.upsert({ where: { telegramUserId }, create: { telegramUserId, ...profile, active: false }, update: profile });
}

export async function findSubscriber(db: PrismaClient, telegramUserId: number): Promise<Subscriber | null> {
  return db.subscriber.findUnique({ where: { telegramUserId: BigInt(telegramUserId) } });
}

export async function selectionOf(db: PrismaClient, subscriber: Subscriber): Promise<Selection> {
  const rows = await db.subscription.findMany({ where: { subscriberId: subscriber.id }, select: { eventId: true } });
  return { all: subscriber.subscribedAll, ids: new Set(rows.map((r) => r.eventId)) };
}

/**
 * Store a new selection. Program rows that only existed implicitly under
 * "all" keep the time "all" was chosen, so reminders due since then still count.
 */
export async function saveSelection(
  db: PrismaClient,
  subscriber: Subscriber,
  before: Selection,
  after: Selection,
  now: Date,
  activate: boolean,
): Promise<void> {
  const add = [...after.ids].filter((id) => !before.ids.has(id));
  const remove = [...before.ids].filter((id) => !after.ids.has(id));
  const since = before.all ? (subscriber.subscribedAllAt ?? now) : now;
  const subscribedAllAt = after.all ? (before.all ? (subscriber.subscribedAllAt ?? now) : now) : null;

  await db.$transaction([
    db.subscriber.update({
      where: { id: subscriber.id },
      data: { subscribedAll: after.all, subscribedAllAt, ...(activate ? { active: true } : {}) },
    }),
    db.subscription.createMany({
      data: add.map((eventId) => ({ subscriberId: subscriber.id, eventId, createdAt: since })),
      skipDuplicates: true,
    }),
    db.subscription.deleteMany({ where: { subscriberId: subscriber.id, eventId: { in: remove } } }),
  ]);
}

// ---------------------------------------------------------------------------
// "እገኛለሁ"

/** The programs (of these) this subscriber said they will come to. */
export async function rsvpIdsOf(db: PrismaClient, subscriberId: number, eventIds: readonly number[]): Promise<Set<number>> {
  if (eventIds.length === 0) return new Set();
  const rows = await db.rsvp.findMany({ where: { subscriberId, eventId: { in: [...eventIds] } }, select: { eventId: true } });
  return new Set(rows.map((r) => r.eventId));
}

/** Say "እገኛለሁ" (going) or take it back. Pressing twice at once never makes two rows. */
export async function setRsvp(db: PrismaClient, subscriberId: number, eventId: number, going: boolean): Promise<void> {
  if (going) await db.rsvp.createMany({ data: [{ subscriberId, eventId }], skipDuplicates: true });
  else await db.rsvp.deleteMany({ where: { subscriberId, eventId } });
}

/** /stop. Returns false if the user never started the bot. Choices are kept for a later /start. */
export async function deactivate(db: PrismaClient, telegramUserId: number): Promise<boolean> {
  const { count } = await db.subscriber.updateMany({
    where: { telegramUserId: BigInt(telegramUserId) },
    data: { active: false },
  });
  return count > 0;
}

/**
 * /forget: delete the subscriber and everything stored about them. The database removes their
 * subscriptions, reminder logs, message deliveries, "እገኛለሁ" (RSVPs) and inbox messages with their
 * replies with them (onDelete: Cascade); a message addressed to them alone keeps its history
 * without them (SetNull). Their unused or old admin login links go too. Any table added later
 * that points at a subscriber must cascade the same way. Returns false if there was nothing to delete.
 */
export async function forgetSubscriber(db: PrismaClient, telegramUserId: number): Promise<boolean> {
  const id = BigInt(telegramUserId);
  const [subscribers] = await db.$transaction([
    db.subscriber.deleteMany({ where: { telegramUserId: id } }),
    db.adminLoginToken.deleteMany({ where: { telegramUserId: id } }),
  ]);
  return subscribers.count > 0;
}
