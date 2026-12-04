/**
 * Everything the bot says, as pure functions returning Telegram HTML.
 * Copy is Amharic and follows the committee's spelling (see CLAUDE.md).
 */

import { splitDuration } from "../src/lib/countdown";
import {
  ethiopianDateAt,
  ethiopianMonthName,
  ethiopianTimeLabel,
  formatEthiopianLong,
  formatEthiopianMonthDay,
  formatEthiopianWeekdayMonthDay,
  toAddis,
} from "../src/lib/ethiopian-date";
import { eventTimeText, eventVenueText } from "../src/lib/event-display";
import type { JubileeEvent } from "../src/lib/events";
import { gz } from "../src/lib/geez";
import { encodeCallback } from "./picker";
import {
  REMINDER_OFFSET_LABELS,
  REMINDER_TIME_LABEL,
  reminderPlan,
  type PlannedReminder,
  type ReminderOffsetDays,
} from "../src/lib/reminders";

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
] as const;

const OFFSETS_SENTENCE = `ከእያንዳንዱ መርሐግብር ፪ ሳምንት፣ ፩ ሳምንት እና ፫ ቀን በፊት ${REMINDER_TIME_LABEL} ላይ`;

export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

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
  lines.push(
    `📅 ${formatEthiopianLong(e.startsAt)}`,
    `🕘 ${escapeHtml(eventTimeText(e))}`,
    `📍 ${escapeHtml(eventVenueText(e))}`,
  );
  return lines.join("\n");
}

/** "• ከ፩ ሳምንት በፊት — እሑድ ኅዳር ፳ ከጠዋቱ 3:00" */
export function reminderLine(r: PlannedReminder): string {
  const { hour, minute } = toAddis(r.at);
  return `• ${REMINDER_OFFSET_LABELS[r.offsetDays]} — ${formatEthiopianWeekdayMonthDay(r.at)} ${ethiopianTimeLabel(hour, minute)}`;
}

/** Two lines per program: name and day, then the reminder days still to come. */
export function programReminderLines(e: JubileeEvent, now: number): string {
  const plan = reminderPlan(e, now);
  const when =
    plan.length > 0
      ? `ማሳሰቢያ፦ ${plan.map((r) => formatEthiopianMonthDay(ethiopianDateAt(r.at))).join("፣ ")}`
      : "መርሐግብሩ ስለቀረበ ማሳሰቢያ አይላክም";
  return `<b>${escapeHtml(e.shortTitle)}</b> · ${formatEthiopianWeekdayMonthDay(e.startsAt)}\n    ${when}`;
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
    lines.push("", `${seasonText(events)} ${gz(events.length)} መርሐግብሮች ይካሄዳሉ።`);
  }
  lines.push(
    "",
    `${OFFSETS_SENTENCE} በዚህ bot እናስታውስዎታለን።`,
    "",
    "ማሳሰቢያ የሚፈልጉትን ከታች ይምረጡ፦",
  );
  return lines.join("\n");
}

export function subscribedEventMessage(e: JubileeEvent, now: number): string {
  const plan = reminderPlan(e, now);
  const lines = ["✅ ማሳሰቢያ ተመዝግቧል።", "", eventDetails(e), ""];
  if (plan.length > 0) {
    lines.push("<b>ማሳሰቢያዎቹ የሚደርሱዎት፦</b>", ...plan.map(reminderLine));
  } else {
    lines.push("መርሐግብሩ ስለቀረበ ከዚህ በኋላ የሚላክ ማሳሰቢያ የለም።");
  }
  return lines.join("\n");
}

export function subscribedAllMessage(upcoming: readonly JubileeEvent[], now: number): string {
  const lines = ["✅ ለሁሉም መርሐግብሮች ማሳሰቢያ ተመዝግቧል።", `${OFFSETS_SENTENCE} መልእክት ይደርስዎታል።`];
  if (upcoming.length > 0) {
    lines.push("", "<b>የማሳሰቢያ ቀኖች</b>", ...upcoming.map((e) => programReminderLines(e, now)));
  }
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
      const lines = ["<b>የእርስዎ ማሳሰቢያዎች</b>", "ለሁሉም መርሐግብሮች ተመዝግበዋል።"];
      if (state.upcoming.length > 0) lines.push("", ...state.upcoming.map((e) => programReminderLines(e, now)));
      else lines.push("", NO_UPCOMING);
      return lines.join("\n");
    }
    case "some":
      if (state.chosen.length === 0) return "እስካሁን ለየትኛውም መርሐግብር አልተመዘገቡም። ከታች ይምረጡ፦";
      return ["<b>የእርስዎ ማሳሰቢያዎች</b>", "", ...state.chosen.map((e) => programReminderLines(e, now))].join("\n");
  }
}

export const STOP_MESSAGE =
  "ማሳሰቢያዎችዎ ቆመዋል፤ ከእንግዲህ መልእክት አንልክልዎትም።\nእንደገና ለመጀመር /start ይላኩ፤ ቀድሞ የመረጧቸው መርሐግብሮች ይመለሳሉ።";

export const HELP_MESSAGE = [
  "የሚከተሉትን ትእዛዞች መጠቀም ይችላሉ፦",
  "/start — ማሳሰቢያ ለመመዝገብ",
  "/next — ቀጣዩ መርሐግብር",
  "/my — የእኔ ማሳሰቢያዎች",
  "/stop — ማሳሰቢያዎችን ለማቆም",
].join("\n");

export const ERROR_MESSAGE = "ይቅርታ፣ ችግር ተፈጥሯል። እባክዎ ትንሽ ቆይተው እንደገና ይሞክሩ።";

// ---------------------------------------------------------------------------
// Reminders (milestone 5)

export const REMINDER_HEADERS: Record<ReminderOffsetDays, string> = {
  14: "ሁለት ሳምንት ቀረው",
  7: "አንድ ሳምንት ቀረው",
  3: "ሦስት ቀን ቀረው",
};

/** Closing line, in the style of the posters. */
export const INVITATION = "በዕለቱ ተገኝታችኹ የበረከቱ ተሳታፊ እንድትኾኑ ኹላችኹም በእግዚአብሔር ስም ተጋብዛችኋል።";

export const REMINDER_BUTTON_OTHERS = "ሌሎች መርሐግብሮች";

/** The reminder itself: header by offset, the program's details, the invitation. */
export function reminderMessage(e: JubileeEvent, offsetDays: ReminderOffsetDays): string {
  return [`⏰ <b>${REMINDER_HEADERS[offsetDays]}</b>`, "", eventDetails(e), "", INVITATION].join("\n");
}

export type KeyButton = { text: string; data: string } | { text: string; webAppUrl: string };

/** Buttons under a reminder: open the map (only with an https web app) and the program picker. */
export function reminderButtons(webAppUrl: string | null): KeyButton[][] {
  const rows: KeyButton[][] = [];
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
    `${counts.newlyInactive} ተጠቃሚ botኡን አቁመዋል።`
  );
}

/** Alert for the admins when a run fails unexpectedly (plain text). */
export function adminError(message: string): string {
  return `⚠️ ማሳሰቢያዎችን በመላክ ላይ ያልተጠበቀ ስህተት ተፈጥሯል፦ ${message.slice(0, 500)}`;
}
