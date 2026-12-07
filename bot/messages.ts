/**
 * Everything the bot says, as pure functions returning Telegram HTML.
 * Copy is Amharic and follows the committee's spelling and numerals rule
 * (see CLAUDE.md): Ge'ez numerals only for Ethiopian dates and stop numbers,
 * counts and durations in words, the program count and page numbers in Arabic digits.
 */

import { splitDuration } from "../src/lib/countdown";
import {
  ethiopianDateAt,
  ethiopianMonthName,
  ethiopianTimeLabel,
  formatEthiopianMonthDay,
  formatEthiopianWeekdayMonthDay,
  toAddis,
} from "../src/lib/ethiopian-date";
import { eventDateLong, eventDateShort, eventTimeText, eventVenueText } from "../src/lib/event-display";
import type { JubileeEvent } from "../src/lib/events";
import { gz } from "../src/lib/geez";
import { audienceLabel, type DeliveryCounts } from "../src/lib/broadcast";
import { escapeHtml } from "../src/lib/html";
import { eventPageUrl } from "../src/lib/links";
import { encodeCallback } from "./picker";
import { REMINDER_OFFSET_LABELS, reminderPlan, type PlannedReminder, type ReminderOffsetDays } from "../src/lib/reminders";

export const BUTTONS = {
  all: "ሁሉንም መርሐግብሮች አስታውሰኝ",
  pick: "መርሐግብር ምረጥ",
  map: "ካርታውን ክፈት",
  menu: "ካርታ",
} as const;

/** Command list for setMyCommands. */
export const COMMANDS = [
  { command: "start", description: "ጀምር፤ ማሳሰቢያ ምረጥ" },
  { command: "next", description: "ቀጣዩ መርሐግብር" },
  { command: "my", description: "የእኔ ማሳሰቢያዎች" },
  { command: "stop", description: "ማሳሰቢያዎችን አቁም" },
  { command: "forget", description: "መረጃዬን አጥፋ" },
] as const;

/** In the welcome: what we keep, why, and how to delete it. */
export const PRIVACY_LINE =
  "🔒 የምንይዘው የቴሌግራም ስምዎን፣ የተጠቃሚ ስምዎን፣ የመረጧቸውን መርሐግብሮችና «እገኛለሁ» ያሉባቸውን ብቻ ነው (ለኮሚቴው መልእክት ከላኩም መልእክቱን ለዘጠና ቀን)፤ ማሳሰቢያዎችንና የኮሚቴውን መልእክቶች ለመላክ ብቻ እንጠቀምበታለን። ለማጥፋት /forget ይላኩ።";

const OFFSETS_SENTENCE = "ከእያንዳንዱ መርሐግብር ሁለት ሳምንት፣ አንድ ሳምንት፣ ሦስት ቀን እና አንድ ቀን በፊት";

/** Shown when every reminder for a program is already past. */
const TOO_CLOSE = "ጊዜው በጣም ስለተቃረበ";

/** How many upcoming sends the "all" confirmation lists before pointing to /my. */
export const ALL_CONFIRMATION_PREVIEW = 3;

export { escapeHtml };

// ---------------------------------------------------------------------------
// Building blocks

/** "ከኅዳር እስከ ግንቦት ፳፻፲፱ ዓ.ም" from the first and last program. */
export function seasonText(events: readonly JubileeEvent[]): string {
  const first = ethiopianDateAt(events[0].startsAt);
  const last = ethiopianDateAt(events[events.length - 1].startsAt);
  const from = ethiopianMonthName(first.month) + (first.year === last.year ? "" : ` ${gz(first.year)}`);
  return `ከ${from} እስከ ${ethiopianMonthName(last.month)} ${gz(last.year)} ዓ.ም`;
}

/** Title, date, time and venue (plus topic and speaker when the committee has given them). */
export function eventDetails(e: JubileeEvent): string {
  const lines = [`<b>${escapeHtml(e.title)}</b>`];
  for (const part of e.parts) lines.push(escapeHtml(part));
  if (e.topic) lines.push(`ርዕስ፦ ${escapeHtml(e.topic)}${e.topicSubtitle ? `፤ ${escapeHtml(e.topicSubtitle)}` : ""}`);
  if (e.speaker) lines.push(`በ${escapeHtml(e.speaker.title)} ${escapeHtml(e.speaker.name)}`);
  // Text labels, not emoji: Android draws 📅 as a Gregorian calendar page next to the Ethiopian date.
  lines.push(
    `<b>ቀን፦</b> ${eventDateLong(e)}`,
    `<b>ሰዓት፦</b> ${escapeHtml(eventTimeText(e))}`,
    `<b>ቦታ፦</b> ${escapeHtml(eventVenueText(e))}`,
  );
  return lines.join("\n");
}

/** "እሑድ ኅዳር ፳፯ ከጠዋቱ 3:00" */
function sendTimeText(at: number): string {
  const { hour, minute } = toAddis(at);
  return `${formatEthiopianWeekdayMonthDay(at)} ${ethiopianTimeLabel(hour, minute)}`;
}

/** "• ከአንድ ሳምንት በፊት፦ እሑድ ኅዳር ፳ ከጠዋቱ 3:00" */
export function reminderLine(r: PlannedReminder): string {
  return `• ${REMINDER_OFFSET_LABELS[r.offsetDays]}፦ ${sendTimeText(r.at)}`;
}

/** One compact line for /my: "<b>ያሬዳዊ ዜማ</b> · ታኅሣሥ ፲፩ · ቀጣይ ማሳሰቢያ፦ ታኅሣሥ ፬" (several days: "ጥር ፲–፲፩") */
export function programStatusLine(e: JubileeEvent, now: number): string {
  const [next] = reminderPlan(e, now);
  const when = next ? `ቀጣይ ማሳሰቢያ፦ ${formatEthiopianMonthDay(ethiopianDateAt(next.at))}` : "ማሳሰቢያ አይላክም";
  return `<b>${escapeHtml(e.shortTitle)}</b> · ${eventDateShort(e)} · ${when}`;
}

/** The next `count` reminder sends across these programs, earliest first: "• ያሬዳዊ ዜማ፦ እሑድ ኅዳር ፳፯ ከጠዋቱ 3:00" */
export function nextSendLines(events: readonly JubileeEvent[], now: number, count: number): string[] {
  return events
    .flatMap((e) => reminderPlan(e, now).map((r) => ({ e, at: r.at })))
    .sort((a, b) => a.at - b.at)
    .slice(0, count)
    .map(({ e, at }) => `• ${escapeHtml(e.shortTitle)}፦ ${sendTimeText(at)}`);
}

/** "12 ቀን ከ5 ሰዓት", "5 ሰዓት ከ20 ደቂቃ", "20 ደቂቃ" */
export function remainingText(ms: number): string {
  const [d, h, m] = splitDuration(ms);
  if (d > 0) return h > 0 ? `${d} ቀን ከ${h} ሰዓት` : `${d} ቀን`;
  if (h > 0) return m > 0 ? `${h} ሰዓት ከ${m} ደቂቃ` : `${h} ሰዓት`;
  return `${Math.max(1, m)} ደቂቃ`;
}

// ---------------------------------------------------------------------------
// Messages

export type WelcomeNotice = "unknown-program" | "past-program" | null;

const NOTICES: Record<Exclude<WelcomeNotice, null>, string> = {
  "unknown-program": "ይቅርታ፣ የተከተሉት ሊንክ ያመለከተውን መርሐግብር ማግኘት አልቻልንም። ከታች ካሉት አማራጮች ይምረጡ።",
  "past-program": "ለዚህ መርሐግብር የማሳሰቢያ ጊዜው አልፏል። ለሚቀጥሉት መርሐግብሮች ከታች ይመዝገቡ።",
};

export function welcomeMessage(firstName: string, events: readonly JubileeEvent[], notice: WelcomeNotice = null): string {
  const lines: string[] = [];
  if (notice) lines.push(NOTICES[notice], "");
  lines.push(`ሰላም ${escapeHtml(firstName)}!`, "");
  lines.push("<b>የተምሮ ማስተማር ሰንበት ትምህርት ቤት የ80ኛ ዓመት በዓል</b>", "ምስካየ ኅዙናን መድኃኔዓለም ገዳም");
  if (events.length > 0) {
    lines.push("", `${seasonText(events)} ${events.length} መርሐግብሮች ይካሄዳሉ።`);
  }
  lines.push("", `${OFFSETS_SENTENCE} በቴሌግራም እናስታውስዎታለን።`, "", PRIVACY_LINE, "", "ማሳሰቢያ የሚፈልጉትን ከታች ይምረጡ፦");
  return lines.join("\n");
}

export function subscribedEventMessage(e: JubileeEvent, now: number): string {
  const plan = reminderPlan(e, now);
  const lines = ["✅ ማሳሰቢያ ተመዝግቧል።", "", eventDetails(e), ""];
  if (plan.length > 0) {
    lines.push("<b>ማሳሰቢያዎቹ የሚደርሱዎት፦</b>", ...plan.map(reminderLine));
  } else {
    lines.push(`${TOO_CLOSE} ከዚህ በኋላ የሚላክ ማሳሰቢያ የለም።`);
  }
  return lines.join("\n");
}

/** Short on purpose: the next few sends, and /my for the full list. */
export function subscribedAllMessage(upcoming: readonly JubileeEvent[], now: number): string {
  const lines = ["✅ ለሁሉም መርሐግብሮች ማሳሰቢያ ተመዝግቧል።", `${OFFSETS_SENTENCE} መልእክት ይደርስዎታል።`];
  const next = nextSendLines(upcoming, now, ALL_CONFIRMATION_PREVIEW);
  if (next.length > 0) lines.push("", "<b>ቀጣዮቹ ማሳሰቢያዎች፦</b>", ...next);
  lines.push("", "ሙሉ ዝርዝሩን ለማየት /my ይጫኑ");
  return lines.join("\n");
}

export function pickerText(selection: { all: boolean }): string {
  const lines = [
    "<b>መርሐግብር ይምረጡ</b>",
    "ማሳሰቢያ የሚፈልጉትን መርሐግብር ይጫኑ፤ ✓ ያለበት ተመርጧል። እንደገና ሲጫኑት ይሰረዛል።",
  ];
  if (selection.all) lines.push("", "አሁን ለሁሉም መርሐግብሮች ተመዝግበዋል።");
  return lines.join("\n");
}

export const NO_UPCOMING = "ከዚህ በኋላ የሚካሄድ መርሐግብር የለም።";

export function toggledToast(e: Pick<JubileeEvent, "shortTitle">, subscribed: boolean): string {
  return subscribed ? `✓ ${e.shortTitle}` : `ተሰርዟል፦ ${e.shortTitle}`;
}

export const PROGRAM_GONE_TOAST = "ለዚህ መርሐግብር የማሳሰቢያ ጊዜው አልፏል።";

/** /next: `next` is the first program not yet over (see getNextEvent). */
export function nextMessage(next: JubileeEvent | undefined, now: number): string {
  if (!next) return "የ80ኛ ዓመት በዓሉ መርሐግብሮች በሙሉ ተጠናቀዋል።";
  if (now >= next.startsAt) return `<b>ዛሬ እየተካሄደ ነው</b>\n\n${eventDetails(next)}`;
  return `<b>ቀጣዩ መርሐግብር</b>\n\n${eventDetails(next)}\n\n⏳ የቀረው ጊዜ፦ ${remainingText(next.startsAt - now)}`;
}

export type MyState =
  | { kind: "unknown" }
  | { kind: "stopped" }
  | { kind: "all"; upcoming: readonly JubileeEvent[] }
  | { kind: "some"; chosen: readonly JubileeEvent[] };

/** /my */
export function myMessage(state: MyState, now: number): string {
  switch (state.kind) {
    case "unknown":
      return "እስካሁን አልተመዘገቡም። ለመጀመር /start ይላኩ።";
    case "stopped":
      return "ማሳሰቢያዎችዎ ቆመዋል። እንደገና ለመጀመር /start ይላኩ።";
    case "all": {
      const lines = ["<b>የእርስዎ ማሳሰቢያዎች</b>", "ለሁሉም መርሐግብሮች ተመዝግበዋል።", ""];
      if (state.upcoming.length > 0) lines.push(...state.upcoming.map((e) => programStatusLine(e, now)));
      else lines.push(NO_UPCOMING);
      return lines.join("\n");
    }
    case "some":
      if (state.chosen.length === 0) return "እስካሁን ለየትኛውም መርሐግብር አልተመዘገቡም። ከታች ይምረጡ፦";
      return ["<b>የእርስዎ ማሳሰቢያዎች</b>", "", ...state.chosen.map((e) => programStatusLine(e, now))].join("\n");
  }
}

/** Under /my when "እገኛለሁ" buttons follow. */
export const MY_RSVP_HINT = "ለሚቀጥሉት መርሐግብሮች «እገኛለሁ» ለማለት ከታች ይጫኑ፦";

export const STOP_MESSAGE =
  "ማሳሰቢያዎችዎ ቆመዋል፤ ከእንግዲህ መልእክት አንልክልዎትም።\nእንደገና ለመጀመር /start ይላኩ፤ ቀድሞ የመረጧቸው መርሐግብሮች ይመለሳሉ።";

export const HELP_MESSAGE = [
  "የሚከተሉትን ትእዛዞች መጠቀም ይችላሉ፦",
  "/start — ማሳሰቢያ ለመመዝገብ",
  "/next — ቀጣዩ መርሐግብር",
  "/my — የእኔ ማሳሰቢያዎች",
  "/stop — ማሳሰቢያዎችን ለማቆም",
  "/forget — መረጃዎን በሙሉ ለማጥፋት",
].join("\n");

// ---------------------------------------------------------------------------
// /forget

export const FORGET_CONFIRM = [
  "<b>መረጃዎን ማጥፋት</b>",
  "",
  "ስምዎ፣ የመረጧቸው መርሐግብሮች፣ «እገኛለሁ» ያሉባቸው መርሐግብሮች፣ ለኮሚቴው የላኳቸው መልእክቶችና የተላኩልዎት ማሳሰቢያዎችና መልእክቶች መዝገብ በሙሉ ይጠፋሉ፤ ከዚያ በኋላ ምንም መልእክት አይደርስዎትም።",
  "",
  "እርግጠኛ ነዎት?",
].join("\n");
export const FORGET_BUTTONS = { yes: "አዎ፣ መረጃዬን አጥፋ", no: "ተወው" } as const;
export const FORGET_CALLBACKS = { yes: "fg:yes", no: "fg:no" } as const;
export const FORGET_DONE = "መረጃዎ በሙሉ ተሰርዟል። ከእንግዲህ መልእክት አይደርስዎትም።\nእንደገና ለመመዝገብ ከፈለጉ /start ይላኩ።";
export const FORGET_NOTHING = "ስለ እርስዎ የተያዘ መረጃ የለም።";
export const FORGET_KEPT = "ምንም አልተሰረዘም፤ መረጃዎ እንዳለ ነው።";

export const ERROR_MESSAGE = "ይቅርታ፣ ችግር ተፈጥሯል። እባክዎ ትንሽ ቆይተው እንደገና ይሞክሩ።";

// ---------------------------------------------------------------------------
// Admin login (milestone 6). /admin is not in COMMANDS or HELP_MESSAGE: only admins learn of it.

export const ADMIN_LOGIN_BUTTON = "ግባ";
export const ADMIN_NOT_READY = "የአስተዳዳሪ ገጹ ገና አልተዘጋጀም።";

export function adminLoginMessage(url: string): string {
  return [
    "🔐 <b>የአስተዳዳሪ መግቢያ</b>",
    "",
    "ለመግባት ይህን አገናኝ ይክፈቱ፦",
    escapeHtml(url),
    "",
    "አገናኙ ለአሥር ደቂቃ ብቻ ያገለግላል፤ አንድ ጊዜ ብቻ ይሠራል። ለማንም አያጋሩት።",
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Reminders (milestone 5)

export const REMINDER_HEADERS: Record<ReminderOffsetDays, string> = {
  14: "ሁለት ሳምንት ቀረው",
  7: "አንድ ሳምንት ቀረው",
  3: "ሦስት ቀን ቀረው",
  1: "ነገ ነው!",
};

/** Closing line, in the style of the posters. */
export const INVITATION = "በዕለቱ ተገኝታችኹ የበረከቱ ተሳታፊ እንድትኾኑ ኹላችኹም በእግዚአብሔር ስም ተጋብዛችኋል።";

export const REMINDER_BUTTON_OTHERS = "ሌሎች መርሐግብሮች";

/** The reminder itself: header by offset, the program's details, the invitation. */
export function reminderMessage(e: JubileeEvent, offsetDays: ReminderOffsetDays): string {
  return [`⏰ <b>${REMINDER_HEADERS[offsetDays]}</b>`, "", eventDetails(e), "", INVITATION].join("\n");
}

/** Counts in words (CLAUDE.md numerals rule); enough for any number of programs. */
const COUNT_WORDS = ["", "አንድ", "ሁለት", "ሦስት", "አራት", "አምስት", "ስድስት", "ሰባት", "ስምንት", "ዘጠኝ", "አሥር", "አሥራ አንድ", "አሥራ ሁለት", "አሥራ ሦስት", "አሥራ አራት"];

/**
 * Several reminders for one subscriber at the same send time, as one message:
 * a heading with the count, then each program with its own header (soonest
 * first), then the invitation once. One reminder gives the usual reminderMessage.
 */
export function combinedReminderMessage(items: readonly { event: JubileeEvent; offsetDays: ReminderOffsetDays }[]): string {
  if (items.length === 1) return reminderMessage(items[0].event, items[0].offsetDays);
  const lines = [`🔔 <b>የ${COUNT_WORDS[items.length] ?? items.length} መርሐግብሮች ማሳሰቢያ</b>`];
  for (const { event, offsetDays } of items) lines.push("", `⏰ <b>${REMINDER_HEADERS[offsetDays]}</b>`, eventDetails(event));
  lines.push("", INVITATION);
  return lines.join("\n");
}

export type KeyButton = { text: string; data: string } | { text: string; webAppUrl: string } | { text: string; url: string };

/** The button to a program's page. */
export const DETAILS_BUTTON = "ዝርዝር ይመልከቱ";

/**
 * "ዝርዝር ይመልከቱ" rows: one URL button per program, to its page on the site. None without an
 * https WEBAPP_URL (a local address would open nowhere for subscribers). With several programs
 * (one message for several reminders), each button names its program.
 */
export function detailsButtons(webAppUrl: string | null, events: readonly Pick<JubileeEvent, "slug" | "shortTitle">[]): KeyButton[][] {
  const rows: KeyButton[][] = [];
  for (const e of events) {
    const url = eventPageUrl(webAppUrl, e.slug);
    if (url) rows.push([{ text: events.length === 1 ? DETAILS_BUTTON : `${DETAILS_BUTTON} · ${e.shortTitle}`, url }]);
  }
  return rows;
}

/**
 * Buttons under a reminder: "እገኛለሁ" for each program (bot/rsvp.ts builds those rows), the
 * program pages ("ዝርዝር ይመልከቱ"), the map (both only with an https web app) and the program picker.
 */
export function reminderButtons(
  webAppUrl: string | null,
  events: readonly Pick<JubileeEvent, "slug" | "shortTitle">[] = [],
  rsvpRows: readonly KeyButton[][] = [],
): KeyButton[][] {
  const rows: KeyButton[][] = [...rsvpRows, ...detailsButtons(webAppUrl, events)];
  if (webAppUrl) rows.push([{ text: BUTTONS.map, webAppUrl }]);
  rows.push([{ text: REMINDER_BUTTON_OTHERS, data: encodeCallback({ type: "pick" }) }]);
  return rows;
}

export interface RunCounts {
  sent: number;
  /** Past the 21:00 deadline, never sent */
  skipped: number;
  /** Will be retried on the next run, or (permanent errors) not at all */
  failed: number;
  /** Blocked the bot or deleted their account; set inactive */
  newlyInactive: number;
}

/** One line for the admins after a run (plain text). */
export function adminSummary(counts: RunCounts, now: number): string {
  const { hour, minute } = toAddis(now);
  return (
    `📬 ማሳሰቢያዎች (${formatEthiopianWeekdayMonthDay(now)} ${ethiopianTimeLabel(hour, minute)})፦ ` +
    `${counts.sent} ተልኳል፣ ${counts.skipped} ጊዜው አልፎ ቀርቷል፣ ${counts.failed} አልተሳካም፣ ` +
    `${counts.newlyInactive} ተጠቃሚዎች መልእክቶቻችንን አግደዋል።`
  );
}

/** One line for the summary recipients when a committee message is done (plain text). */
export function broadcastSummary(b: { id: number; audience: string; audienceEventShortTitle: string | null; counts: DeliveryCounts }): string {
  const to =
    b.audience === "event"
      ? audienceLabel({ kind: "event", eventId: 0 }, { eventShortTitle: b.audienceEventShortTitle })
      : b.audience === "person"
        ? audienceLabel({ kind: "person", subscriberId: 0 })
        : audienceLabel({ kind: "all" });
  const { sent, failed, blocked } = b.counts;
  return `📢 የኮሚቴው መልእክት (#${b.id}፣ ${to}) ተልኳል፦ ${sent} ደርሷል፣ ${failed} አልተሳካም፣ ${blocked} መልእክቶቻችንን አግደዋል።`;
}

/** Alert for the admins when a run fails unexpectedly (plain text). */
export function adminError(message: string): string {
  return `⚠️ ማሳሰቢያዎችን በመላክ ላይ ያልተጠበቀ ስህተት ተፈጥሯል፦ ${message.slice(0, 500)}`;
}

// ---------------------------------------------------------------------------
// Inbox (only while an owner has turned "ከተመዝጋቢዎች መልእክት ተቀበል" on)

export const INBOX_THANKS = "መልእክትዎ ለኮሚቴው ደርሷል፤ እናመሰግናለን።";
export const INBOX_TOO_LONG = "መልእክትዎ በጣም ረጅም ነው፤ እባክዎ አሳጥረው እንደገና ይላኩ።";
export const INBOX_LIMIT_REACHED = "ዛሬ ብዙ መልእክት ልከዋል፤ እባክዎ ነገ እንደገና ይላኩ።";

/** A committee reply to a subscriber's message (sent as a reply to it). */
export function inboxReplyHtml(text: string): string {
  return `📩 <b>የኮሚቴው መልስ</b>\n\n${escapeHtml(text)}`;
}
