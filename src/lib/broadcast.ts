/**
 * Messages from the committee to subscribers ("broadcasts"): the rules shared by the admin page
 * (which queues them and shows the preview) and the bot (which sends them). Pure.
 *
 * Audiences: everyone active, the subscribers of one program (those who chose it and those
 * subscribed to all programs), or one person. Stopped subscribers (/stop, or blocked the bot)
 * never get messages. Nothing is sent between 21:00 and 07:00 Addis time.
 */

import { addisInstant, ethiopianTimeLabel, toAddis } from "./ethiopian-date";
import { escapeHtml } from "./html";
import { eventPageUrl } from "./links";

/** First line of every message, in bold. */
export const BROADCAST_HEADER = "📢 የተምሮ ማስተማር 80ኛ ዓመት በዓል ኮሚቴ";
export const BROADCAST_MAX_CHARS = 1000;

export type Audience = { kind: "all" } | { kind: "event"; eventId: number } | { kind: "person"; subscriberId: number };

export type ButtonChoice = { kind: "none" } | { kind: "map" } | { kind: "event"; slug: string };

/** Button labels, as on the reminders. */
export const BROADCAST_BUTTONS = { event: "ዝርዝር ይመልከቱ", map: "ካርታውን ክፈት" } as const;

/** Characters as people count them (code points, so an emoji counts once). */
export function textLength(text: string): number {
  return [...text].length;
}

export const BROADCAST_ERRORS = {
  empty: "መልእክቱ ባዶ ነው።",
  tooLong: `መልእክቱ ከ${BROADCAST_MAX_CHARS} ፊደላት መብለጥ የለበትም።`,
} as const;

/** Trim and check a message as written. Line breaks are kept; Windows line ends become \n. */
export function validateBroadcastText(raw: unknown): { ok: true; text: string } | { ok: false; error: string } {
  const text = String(raw ?? "")
    .replace(/\r\n?/g, "\n")
    .trim();
  if (!text) return { ok: false, error: BROADCAST_ERRORS.empty };
  if (textLength(text) > BROADCAST_MAX_CHARS) return { ok: false, error: BROADCAST_ERRORS.tooLong };
  return { ok: true, text };
}

/**
 * The message exactly as sent (Telegram HTML): the bold header, a blank line, the text escaped.
 * The admin page's preview shows this same string.
 */
export function broadcastHtml(text: string): string {
  return `<b>${BROADCAST_HEADER}</b>\n\n${escapeHtml(text)}`;
}

/** The message's button, or null: URL and Mini App buttons need an https site. */
export function broadcastButton(
  choice: ButtonChoice,
  webAppUrl: string | null,
): { text: string; url: string } | { text: string; webAppUrl: string } | null {
  if (!webAppUrl || !webAppUrl.startsWith("https://")) return null;
  if (choice.kind === "map") return { text: BROADCAST_BUTTONS.map, webAppUrl };
  if (choice.kind === "event") {
    const url = eventPageUrl(webAppUrl, choice.slug);
    return url ? { text: BROADCAST_BUTTONS.event, url } : null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Audiences

export interface AudienceMember {
  id: number;
  active: boolean;
  subscribedAll: boolean;
}

/** Whether a subscriber gets a message for this audience. `chosen`: the programs they chose. */
export function inAudience(s: AudienceMember, chosen: ReadonlySet<number>, a: Audience): boolean {
  if (!s.active) return false;
  switch (a.kind) {
    case "all":
      return true;
    case "event":
      return s.subscribedAll || chosen.has(a.eventId);
    case "person":
      return s.id === a.subscriberId;
  }
}

/** The same rule as a database filter (Prisma's SubscriberWhereInput). */
export function audienceWhere(a: Audience) {
  switch (a.kind) {
    case "all":
      return { active: true };
    case "event":
      return { active: true, OR: [{ subscribedAll: true }, { subscriptions: { some: { eventId: a.eventId } } }] };
    case "person":
      return { active: true, id: a.subscriberId };
  }
}

/** Stored form: the Broadcast row's audience columns. */
export function audienceColumns(a: Audience): { audience: Audience["kind"]; audienceEventId: number | null; audienceSubscriberId: number | null } {
  return {
    audience: a.kind,
    audienceEventId: a.kind === "event" ? a.eventId : null,
    audienceSubscriberId: a.kind === "person" ? a.subscriberId : null,
  };
}

/** Back from the stored columns; null for a one-person message whose person used /forget. */
export function audienceFromColumns(row: {
  audience: string;
  audienceEventId: number | null;
  audienceSubscriberId: number | null;
}): Audience | null {
  if (row.audience === "all") return { kind: "all" };
  if (row.audience === "event" && row.audienceEventId !== null) return { kind: "event", eventId: row.audienceEventId };
  if (row.audience === "person" && row.audienceSubscriberId !== null) return { kind: "person", subscriberId: row.audienceSubscriberId };
  return null;
}

/** "ለሁሉም ተመዝጋቢዎች", "ለያሬዳዊ ዜማ ተመዝጋቢዎች", "ለአበበ" */
export function audienceLabel(a: Audience | null, names: { eventShortTitle?: string | null; personName?: string | null } = {}): string {
  if (!a) return "ለአንድ ሰው (መረጃውን አጥፍቷል)";
  switch (a.kind) {
    case "all":
      return "ለሁሉም ተመዝጋቢዎች";
    case "event":
      return `ለ${names.eventShortTitle ?? "መርሐግብሩ"} ተመዝጋቢዎች`;
    case "person":
      return names.personName ? `ለ${names.personName}` : "ለአንድ ሰው";
  }
}

/** Same audience, for the "third message in a week" warning. */
export function sameAudience(a: Audience, b: Audience): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "event" && b.kind === "event") return a.eventId === b.eventId;
  if (a.kind === "person" && b.kind === "person") return a.subscriberId === b.subscriberId;
  return true;
}

export const REPEAT_WINDOW_MS = 7 * 86_400_000;
/** Messages already sent or queued to the same audience in the last seven days before we warn. */
export const REPEAT_WARN_AT = 2;

/** Warn (never block) when this would be the third message to the same audience within a week. */
export function repeatWarning(recent: readonly { audience: Audience | null; createdAt: number }[], a: Audience, now: number): boolean {
  const count = recent.filter((r) => r.audience && sameAudience(r.audience, a) && now - r.createdAt < REPEAT_WINDOW_MS).length;
  return count >= REPEAT_WARN_AT;
}

// ---------------------------------------------------------------------------
// Quiet hours: no messages from 21:00 until 07:00 Addis time

export const QUIET_FROM_HOUR = 21;
export const QUIET_UNTIL_HOUR = 7;
/** "ከምሽቱ 3:00 እስከ ከጠዋቱ 1:00" */
export const QUIET_HOURS_TEXT = `${ethiopianTimeLabel(QUIET_FROM_HOUR)} እስከ ${ethiopianTimeLabel(QUIET_UNTIL_HOUR)}`;

export function inQuietHours(now: number): boolean {
  const { hour } = toAddis(now);
  return hour >= QUIET_FROM_HOUR || hour < QUIET_UNTIL_HOUR;
}

/** When sending may start: now outside the quiet hours, else the next 07:00 Addis. */
export function quietHoursEnd(now: number): number {
  if (!inQuietHours(now)) return now;
  const { hour } = toAddis(now);
  // After 21:00 the morning is tomorrow (Addis has no DST: 24 hours later is the next day).
  const day = toAddis(hour >= QUIET_FROM_HOUR ? now + 86_400_000 : now);
  return addisInstant({ year: day.year, month: day.month, day: day.day }, QUIET_UNTIL_HOUR, 0);
}

// ---------------------------------------------------------------------------
// Results

export type DeliveryStatus = "pending" | "sending" | "sent" | "failed" | "blocked";

export interface DeliveryCounts {
  sent: number;
  failed: number;
  blocked: number;
  /** Not sent yet (waiting, or claimed and in flight) */
  waiting: number;
}

export function countDeliveries(rows: readonly { status: string; count: number }[]): DeliveryCounts {
  const c: DeliveryCounts = { sent: 0, failed: 0, blocked: 0, waiting: 0 };
  for (const r of rows) {
    if (r.status === "sent") c.sent += r.count;
    else if (r.status === "failed") c.failed += r.count;
    else if (r.status === "blocked") c.blocked += r.count;
    else c.waiting += r.count;
  }
  return c;
}

export const BROADCAST_STATUS_LABELS: Record<string, string> = {
  queued: "በመጠባበቅ ላይ",
  sending: "በመላክ ላይ",
  done: "ተልኳል",
  cancelled: "ተሰርዟል",
};
