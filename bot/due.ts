/**
 * Which reminders are due at a given moment. Pure: the scheduler, the preview
 * tool and the tests all call this with plain data.
 *
 * A reminder (subscriber, event, offset) is due at `now` when:
 *  - the event is published, and the subscriber is active;
 *  - its send time (reminderSchedule: 09:00 Addis 14, 7 and 3 days before, and
 *    18:00 the evening before) has come, and the 21:00 catch-up deadline that
 *    day has not passed;
 *  - the subscriber asked for it before the send time: a Subscription created
 *    earlier, or subscribedAll turned on earlier. This uses reminderPlan, the
 *    same function the bot uses to promise dates, so promises and sends agree;
 *  - no ReminderLog row exists for it yet (each offset is sent at most once,
 *    even if the event's date changes later).
 */

import { reminderDeadline, reminderPlan, reminderSchedule, type ReminderOffsetDays } from "../src/lib/reminders";
import { toAddis } from "../src/lib/ethiopian-date";

export interface DueEvent {
  id: number;
  startsAt: number;
  published: boolean;
}

export interface DueSubscriber {
  id: number;
  active: boolean;
  subscribedAll: boolean;
  /** ms since epoch, or null */
  subscribedAllAt: number | null;
}

export interface DueSubscription {
  subscriberId: number;
  eventId: number;
  /** ms since epoch */
  createdAt: number;
}

export interface DueLog {
  subscriberId: number;
  eventId: number;
  offsetDays: number;
}

export interface DueReminder {
  subscriberId: number;
  eventId: number;
  offsetDays: ReminderOffsetDays;
  /** Send time */
  at: number;
}

export interface DueResult {
  /** Send these now, earliest send time first */
  due: DueReminder[];
  /** Due earlier today but past the 21:00 deadline: skipped for good (logged, never sent) */
  missed: DueReminder[];
}

const key = (subscriberId: number, eventId: number, offsetDays: number) => `${subscriberId}:${eventId}:${offsetDays}`;

function sameAddisDay(a: number, b: number): boolean {
  const x = toAddis(a);
  const y = toAddis(b);
  return x.year === y.year && x.month === y.month && x.day === y.day;
}

export function dueReminders(
  events: readonly DueEvent[],
  subscribers: readonly DueSubscriber[],
  subscriptions: readonly DueSubscription[],
  logs: readonly DueLog[],
  now: number,
): DueResult {
  // Only send times that are today (Addis) matter: anything older is either sent or long skipped.
  const todays = events
    .filter((e) => e.published)
    .map((event) => ({ event, slots: reminderSchedule(event).filter((r) => r.at <= now && sameAddisDay(r.at, now)) }))
    .filter((x) => x.slots.length > 0);
  if (todays.length === 0) return { due: [], missed: [] };

  const sent = new Set(logs.map((l) => key(l.subscriberId, l.eventId, l.offsetDays)));
  const subscribedAt = new Map<string, number>();
  for (const s of subscriptions) subscribedAt.set(`${s.subscriberId}:${s.eventId}`, s.createdAt);

  const due: DueReminder[] = [];
  const missed: DueReminder[] = [];

  for (const { event, slots } of todays) {
    for (const sub of subscribers) {
      if (!sub.active) continue;

      // When this subscriber started wanting reminders for this event (the earlier of the two ways).
      const since = [
        subscribedAt.get(`${sub.id}:${event.id}`),
        sub.subscribedAll ? (sub.subscribedAllAt ?? undefined) : undefined,
      ].filter((t): t is number => t !== undefined);
      if (since.length === 0) continue;
      const promised = new Set(reminderPlan(event, Math.min(...since)).map((r) => r.offsetDays));

      for (const slot of slots) {
        if (!promised.has(slot.offsetDays)) continue;
        if (sent.has(key(sub.id, event.id, slot.offsetDays))) continue;
        const reminder: DueReminder = { subscriberId: sub.id, eventId: event.id, offsetDays: slot.offsetDays, at: slot.at };
        (now <= reminderDeadline(slot.at) ? due : missed).push(reminder);
      }
    }
  }

  const order = (a: DueReminder, b: DueReminder) => a.at - b.at || a.eventId - b.eventId || a.subscriberId - b.subscriberId;
  return { due: due.sort(order), missed: missed.sort(order) };
}

/** One message to one subscriber: every reminder they have due at the same send time. */
export interface DueBatch {
  subscriberId: number;
  at: number;
  /** Soonest program first (smallest offset); one or more */
  reminders: DueReminder[];
}

/**
 * Group due reminders into messages: one per (subscriber, send time). With
 * programs on consecutive Sundays, the 7-day reminder of one and the 14-day
 * reminder of the next fall on the same Sunday at 09:00; they go out together.
 * Reminders of the same subscriber at different send times (a missed 09:00
 * caught up at 18:00) stay separate messages. Order follows `due`.
 */
export function groupBySendTime(due: readonly DueReminder[]): DueBatch[] {
  const batches = new Map<string, DueBatch>();
  for (const r of due) {
    const k = `${r.subscriberId}:${r.at}`;
    const batch = batches.get(k);
    if (batch) batch.reminders.push(r);
    else batches.set(k, { subscriberId: r.subscriberId, at: r.at, reminders: [r] });
  }
  for (const b of batches.values()) b.reminders.sort((x, y) => x.offsetDays - y.offsetDays || x.eventId - y.eventId);
  return [...batches.values()];
}
