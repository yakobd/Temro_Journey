/**
 * The admin page's program form: reading, validation, warnings and the audit
 * diff. Pure, and safe for client components: the form shows the same
 * warnings live that the server checks on save.
 *
 * Times are entered on the Western clock (an <input type="time">) and shown on
 * the Ethiopian clock beside it; the date is Gregorian with the Ethiopian date
 * beside it. Both are stored as one instant (startsAt), Addis Ababa time.
 */

import {
  addisInstant,
  ethiopianTimeLabel,
  formatEthiopianLong,
  toAddis,
  weekdayName,
  weekdayOf,
  type GregorianDate,
} from "../ethiopian-date";

// ---------------------------------------------------------------------------
// Fields

/** What the form sends, as text (checkboxes as booleans). */
export interface EventFormInput {
  title: string;
  shortTitle: string;
  /** YYYY-MM-DD, Gregorian */
  date: string;
  /** HH:MM, Western clock, Addis Ababa */
  time: string;
  startTimeConfirmed: boolean;
  venue: string;
  topic: string;
  topicSubtitle: string;
  speakerTitle: string;
  speakerName: string;
  speakerPhoto: string;
  /** One sub-program per line */
  parts: string;
  published: boolean;
  note: string;
}

export type FormField = keyof EventFormInput;

/** The database update a valid form makes. */
export interface EventUpdate {
  title: string;
  shortTitle: string;
  startsAt: Date;
  startTimeConfirmed: boolean;
  /** Derived from the time when it is confirmed ("ከጠዋቱ 3:30 ጀምሮ"), else null */
  timeLabel: string | null;
  venue: string | null;
  topic: string | null;
  topicSubtitle: string | null;
  speakerTitle: string | null;
  speakerName: string | null;
  speakerPhoto: string | null;
  parts: string[];
  published: boolean;
  note: string | null;
}

/** Amharic labels, for the form and the audit log. */
export const FIELD_LABELS: Record<FormField | "startsAt" | "timeLabel", string> = {
  title: "የመርሐግብሩ ሙሉ ስም",
  shortTitle: "አጭር ስም (በካርታው ላይ)",
  date: "ቀን (በፈረንጆች አቆጣጠር)",
  time: "የመጀመሪያ ሰዓት (በፈረንጆች ሰዓት)",
  startsAt: "ቀንና ሰዓት",
  startTimeConfirmed: "ሰዓቱ ተረጋግጧል",
  timeLabel: "የሰዓቱ ጽሑፍ",
  venue: "ቦታ",
  topic: "ርዕስ",
  topicSubtitle: "ንዑስ ርዕስ",
  speakerTitle: "የተናጋሪው ማዕረግ",
  speakerName: "የተናጋሪው ስም",
  speakerPhoto: "የተናጋሪው ፎቶ",
  parts: "ንዑስ መርሐግብሮች (በየመስመሩ አንድ)",
  published: "በካርታው ላይ ይታይ",
  note: "የኮሚቴ ማስታወሻ (ለሕዝብ አይታይም)",
};

const MAX_LENGTH: Partial<Record<FormField, number>> = {
  title: 150,
  shortTitle: 40,
  venue: 150,
  topic: 200,
  topicSubtitle: 200,
  speakerTitle: 60,
  speakerName: 100,
  note: 2000,
};
const MAX_PARTS = 12;
const MAX_PART_LENGTH = 120;

export const MESSAGES = {
  required: "ይህ መስክ መሞላት አለበት።",
  tooLong: "በጣም ረጅም ነው፤ እባክዎ ያሳጥሩት።",
  date: "ትክክለኛ ቀን ያስገቡ።",
  time: "ትክክለኛ ሰዓት ያስገቡ (ለምሳሌ 09:30)።",
  photo: "የፎቶው አድራሻ ትክክል አይደለም። ፎቶውን እንደገና ይስቀሉ።",
  speakerNameNeeded: "ማዕረግ ወይም ፎቶ ካለ የተናጋሪው ስም ያስፈልጋል።",
  tooManyParts: "ንዑስ መርሐግብሮቹ በጣም ብዙ ናቸው።",
  partTooLong: "ከንዑስ መርሐግብሮቹ አንዱ በጣም ረጅም ነው።",
} as const;

// ---------------------------------------------------------------------------
// Reading

/** A FormData (or any getter) → EventFormInput, trimmed. */
export function readEventForm(get: (name: string) => FormDataEntryValue | null): EventFormInput {
  const text = (name: FormField) => {
    const v = get(name);
    return typeof v === "string" ? v.trim() : "";
  };
  const checked = (name: FormField) => get(name) === "on" || get(name) === "true";
  return {
    title: text("title"),
    shortTitle: text("shortTitle"),
    date: text("date"),
    time: text("time"),
    startTimeConfirmed: checked("startTimeConfirmed"),
    venue: text("venue"),
    topic: text("topic"),
    topicSubtitle: text("topicSubtitle"),
    speakerTitle: text("speakerTitle"),
    speakerName: text("speakerName"),
    speakerPhoto: text("speakerPhoto"),
    // Keep line breaks; trim each line in splitParts.
    parts: typeof get("parts") === "string" ? (get("parts") as string) : "",
    published: checked("published"),
    note: text("note"),
  };
}

/** The form's starting values for a stored program. */
export function formFromEvent(e: {
  title: string;
  shortTitle: string;
  startsAt: Date | number;
  startTimeConfirmed: boolean;
  venue: string | null;
  topic: string | null;
  topicSubtitle: string | null;
  speakerTitle: string | null;
  speakerName: string | null;
  speakerPhoto: string | null;
  parts: string[];
  published: boolean;
  note: string | null;
}): EventFormInput {
  const a = toAddis(e.startsAt);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    title: e.title,
    shortTitle: e.shortTitle,
    date: `${a.year}-${pad(a.month)}-${pad(a.day)}`,
    time: `${pad(a.hour)}:${pad(a.minute)}`,
    startTimeConfirmed: e.startTimeConfirmed,
    venue: e.venue ?? "",
    topic: e.topic ?? "",
    topicSubtitle: e.topicSubtitle ?? "",
    speakerTitle: e.speakerTitle ?? "",
    speakerName: e.speakerName ?? "",
    speakerPhoto: e.speakerPhoto ?? "",
    parts: e.parts.join("\n"),
    published: e.published,
    note: e.note ?? "",
  };
}

// ---------------------------------------------------------------------------
// Parsing pieces (shared by validation, warnings and the live previews)

/** "2026-12-06" → the date, or null if it is not a real calendar date. */
export function parseFormDate(value: string): GregorianDate | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const date = { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  const check = new Date(Date.UTC(date.year, date.month - 1, date.day));
  if (check.getUTCFullYear() !== date.year || check.getUTCMonth() !== date.month - 1 || check.getUTCDate() !== date.day) {
    return null;
  }
  if (date.year < 2025 || date.year > 2030) return null;
  return date;
}

/** "09:30" → { hour: 9, minute: 30 }, or null. */
export function parseFormTime(value: string): { hour: number; minute: number } | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return m ? { hour: Number(m[1]), minute: Number(m[2]) } : null;
}

/** The instant for a date and time in the form, or null if either is invalid. */
export function formInstant(date: string, time: string): number | null {
  const d = parseFormDate(date);
  const t = parseFormTime(time);
  return d && t ? addisInstant(d, t.hour, t.minute) : null;
}

/** Live preview beside the date input: "እሑድ ኅዳር ፳፯ ቀን ፳፻፲፱ ዓ.ም". */
export function datePreview(date: string): string | null {
  const d = parseFormDate(date);
  return d ? formatEthiopianLong(addisInstant(d, 12)) : null;
}

/** Live preview beside the time input: "ከጠዋቱ 3:30". */
export function timePreview(time: string): string | null {
  const t = parseFormTime(time);
  return t ? ethiopianTimeLabel(t.hour, t.minute) : null;
}

/** Sub-programs: one per non-empty line. */
export function splitParts(parts: string): string[] {
  return parts
    .split(/\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** Photos we serve ourselves: committed images or uploads. No "..", no other hosts. */
const PHOTO_PATH = /^\/(images|uploads)\/[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*\.(jpg|jpeg|png|webp)$/;

// ---------------------------------------------------------------------------
// Validation (server-side; the form shows the same messages)

export type ValidationResult =
  | { ok: true; data: EventUpdate }
  | { ok: false; errors: Partial<Record<FormField, string>> };

export function validateEventForm(input: EventFormInput): ValidationResult {
  const errors: Partial<Record<FormField, string>> = {};

  for (const field of ["title", "shortTitle"] as const) {
    if (!input[field]) errors[field] = MESSAGES.required;
  }
  for (const [field, max] of Object.entries(MAX_LENGTH) as [FormField, number][]) {
    const value = input[field];
    if (typeof value === "string" && [...value].length > max) errors[field] = MESSAGES.tooLong;
  }

  const date = parseFormDate(input.date);
  if (!date) errors.date = input.date ? MESSAGES.date : MESSAGES.required;
  const time = parseFormTime(input.time);
  if (!time) errors.time = input.time ? MESSAGES.time : MESSAGES.required;

  if (input.speakerPhoto && !PHOTO_PATH.test(input.speakerPhoto)) errors.speakerPhoto = MESSAGES.photo;
  if ((input.speakerTitle || input.speakerPhoto) && !input.speakerName && !errors.speakerName) {
    errors.speakerName = MESSAGES.speakerNameNeeded;
  }

  const parts = splitParts(input.parts);
  if (parts.length > MAX_PARTS) errors.parts = MESSAGES.tooManyParts;
  else if (parts.some((p) => [...p].length > MAX_PART_LENGTH)) errors.parts = MESSAGES.partTooLong;

  if (Object.keys(errors).length > 0 || !date || !time) return { ok: false, errors };

  const orNull = (s: string) => s || null;
  return {
    ok: true,
    data: {
      title: input.title,
      shortTitle: input.shortTitle,
      startsAt: new Date(addisInstant(date, time.hour, time.minute)),
      startTimeConfirmed: input.startTimeConfirmed,
      timeLabel: input.startTimeConfirmed ? `${ethiopianTimeLabel(time.hour, time.minute)} ጀምሮ` : null,
      venue: orNull(input.venue),
      topic: orNull(input.topic),
      topicSubtitle: orNull(input.topicSubtitle),
      speakerTitle: orNull(input.speakerTitle),
      speakerName: orNull(input.speakerName),
      speakerPhoto: orNull(input.speakerPhoto),
      parts,
      published: input.published,
      note: orNull(input.note),
    },
  };
}

// ---------------------------------------------------------------------------
// Warnings (never block saving)

export interface WarningContext {
  /** The program as stored, before this edit */
  originalStartsAt: number;
  /** Reminders already sent for this program (ReminderLog rows) */
  remindersSent: number;
  /** The programs just before and after this one by stop number, to catch an order mix-up */
  previous?: { shortTitle: string; startsAt: number } | null;
  next?: { shortTitle: string; startsAt: number } | null;
  now: number;
}

/** The committee's spelling (CLAUDE.md): wrong form → right form. */
export const SPELLING: readonly [wrong: string, right: string][] = [
  ["መርኃግብር", "መርሐግብር"],
  ["እሁድ", "እሑድ"],
  ["ህዳር", "ኅዳር"],
  ["ሁላችሁም", "ኹላችኹም"],
  ["ኃይለገብርኤል", "ኃይለ ገብርኤል"],
];

export function formWarnings(input: EventFormInput, ctx: WarningContext): string[] {
  const warnings: string[] = [];
  const date = parseFormDate(input.date);
  const startsAt = formInstant(input.date, input.time);

  if (date && weekdayOf(date) !== 0) {
    warnings.push(`የመረጡት ቀን ${weekdayName(weekdayOf(date))} ነው። መርሐግብሮቹ በሙሉ እሑድ ናቸው፤ ቀኑን ያረጋግጡ።`);
  }
  if (startsAt !== null && startsAt !== ctx.originalStartsAt) {
    if (ctx.remindersSent > 0) {
      warnings.push(
        "ለዚህ መርሐግብር ማሳሰቢያ አስቀድሞ ተልኳል። ቀኑን ወይም ሰዓቱን ከቀየሩ፣ የተላኩት ማሳሰቢያዎች የቀድሞውን ቀን ይዘዋል፤ የቀሩት ማሳሰቢያዎች በአዲሱ ቀን ይላካሉ።",
      );
    }
    if (startsAt < ctx.now) warnings.push("የመረጡት ቀን አልፏል።");
    if (ctx.previous && startsAt <= ctx.previous.startsAt) {
      warnings.push(`ቀኑ ከቀደመው ማረፊያ («${ctx.previous.shortTitle}») በፊት ነው፤ የማረፊያ ቁጥሮቹ ቅደም ተከተል ይዛባል።`);
    }
    if (ctx.next && startsAt >= ctx.next.startsAt) {
      warnings.push(`ቀኑ ከሚቀጥለው ማረፊያ («${ctx.next.shortTitle}») በኋላ ነው፤ የማረፊያ ቁጥሮቹ ቅደም ተከተል ይዛባል።`);
    }
  }

  const allText = [input.title, input.shortTitle, input.venue, input.topic, input.topicSubtitle, input.speakerTitle, input.speakerName, input.parts].join("\n");
  for (const [wrong, right] of SPELLING) {
    if (allText.includes(wrong)) warnings.push(`«${wrong}» ሳይሆን «${right}» ተብሎ ይጻፍ።`);
  }
  return warnings;
}

// ---------------------------------------------------------------------------
// Audit diff

export const AUDIT_FIELDS = [
  "title",
  "shortTitle",
  "startsAt",
  "startTimeConfirmed",
  "timeLabel",
  "venue",
  "topic",
  "topicSubtitle",
  "speakerTitle",
  "speakerName",
  "speakerPhoto",
  "parts",
  "published",
  "note",
] as const;

export type AuditField = (typeof AUDIT_FIELDS)[number];
export type AuditValue = string | boolean | string[] | null;

export interface AuditChange {
  field: AuditField;
  old: AuditValue;
  new: AuditValue;
}

function auditValue(v: unknown): AuditValue {
  if (v instanceof Date) return v.toISOString();
  if (v === undefined || v === "") return null;
  if (Array.isArray(v)) return v.map(String);
  if (typeof v === "string" || typeof v === "boolean" || v === null) return v;
  return String(v);
}

/** The fields that change, with old and new values as stored (JSON-safe). */
export function diffEvent(before: Record<AuditField, unknown>, after: Record<AuditField, unknown>): AuditChange[] {
  const changes: AuditChange[] = [];
  for (const field of AUDIT_FIELDS) {
    const oldValue = auditValue(before[field]);
    const newValue = auditValue(after[field]);
    if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) changes.push({ field, old: oldValue, new: newValue });
  }
  return changes;
}

/** An audit value for people: dates on the Ethiopian calendar and clock, yes/no, lists. */
export function formatAuditValue(field: AuditField, value: AuditValue): string {
  if (value === null || (Array.isArray(value) && value.length === 0)) return "(ባዶ)";
  if (typeof value === "boolean") return value ? "አዎ" : "አይ";
  if (Array.isArray(value)) return value.join(" · ");
  if (field === "startsAt") {
    const at = Date.parse(value);
    if (Number.isNaN(at)) return value;
    const { hour, minute } = toAddis(at);
    return `${formatEthiopianLong(at)} ${ethiopianTimeLabel(hour, minute)}`;
  }
  return value;
}
