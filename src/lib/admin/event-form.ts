/**
 * The admin page's program form (editing a program, or adding a new one):
 * reading, validation, warnings and the audit diff. Pure, and safe for client
 * components: the form shows the same warnings live that the server checks on save.
 *
 * Times are entered on the Western clock (an <input type="time">) and shown on
 * the Ethiopian clock beside it; dates are Gregorian with the Ethiopian date
 * beside them. The first day and time are stored as one instant (startsAt,
 * Addis Ababa time); a program of several days also has its last day (endDate).
 */

import {
  addisInstant,
  ethiopianTimeLabel,
  formatEthiopianLong,
  gregorianToJdn,
  toAddis,
  weekdayName,
  weekdayOf,
  type GregorianDate,
} from "../ethiopian-date";
import { eventDateLong } from "../event-display";
import { dateColumnToGregorian, gregorianToDateColumn } from "../events";
import { validateMediaUrl } from "../media-links";

// ---------------------------------------------------------------------------
// Fields

/** What the form sends, as text (checkboxes as booleans). */
export interface EventFormInput {
  title: string;
  shortTitle: string;
  /** YYYY-MM-DD, Gregorian: the (first) day */
  date: string;
  /** YYYY-MM-DD, Gregorian: the last day of a program of several days; empty for one day */
  endDate: string;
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
  /** Program page: short introduction */
  intro: string;
  /** Program page: "ይዘት", one item per entry (the list editor sends one field per line) */
  content: string[];
  /** Program page: "ዓላማ", one item per entry */
  goals: string[];
  /** Livestream address (https: YouTube, Facebook or t.me); empty for none */
  liveUrl: string;
  /** Recording address, same rules */
  recordingUrl: string;
  /** Show "N ሰዎች እንደሚገኙ ገልጸዋል" on the program page */
  showRsvpCount: boolean;
  published: boolean;
  note: string;
}

/** The form for a new program: the same fields plus its slug. */
export interface NewEventFormInput extends EventFormInput {
  slug: string;
}

export type FormField = keyof NewEventFormInput;

/** The database update a valid form makes. */
export interface EventUpdate {
  title: string;
  shortTitle: string;
  startsAt: Date;
  /** DATE column (midnight UTC of the last day), or null for a one-day program */
  endDate: Date | null;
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
  intro: string | null;
  content: string[];
  goals: string[];
  liveUrl: string | null;
  recordingUrl: string | null;
  showRsvpCount: boolean;
  published: boolean;
  note: string | null;
}

/** Amharic labels, for the form and the audit log. */
export const FIELD_LABELS: Record<FormField | "startsAt" | "timeLabel", string> = {
  slug: "የአድራሻ ስም (በላቲን ፊደላት)",
  title: "የመርሐግብሩ ሙሉ ስም",
  shortTitle: "አጭር ስም (በካርታው ላይ)",
  date: "ቀን (በፈረንጆች አቆጣጠር)",
  endDate: "የመጨረሻ ቀን (ከአንድ ቀን በላይ ለሚቆይ መርሐግብር ብቻ)",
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
  intro: "መግቢያ",
  content: "ይዘት",
  goals: "ዓላማ",
  liveUrl: "የቀጥታ ስርጭት አድራሻ",
  recordingUrl: "የቪዲዮ ቅጂ አድራሻ",
  showRsvpCount: "«እገኛለሁ» ያሉትን ቁጥር በገጹ ላይ አሳይ",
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
  intro: 1000,
  note: 2000,
};
const MAX_PARTS = 12;
const MAX_PART_LENGTH = 120;
/** "ይዘት" and "ዓላማ": items per list, and characters per item. */
export const MAX_LIST_ITEMS = 20;
export const MAX_LIST_ITEM_LENGTH = 300;
/** Longest program, first day to last day. */
export const MAX_PROGRAM_DAYS = 14;

/**
 * Slugs: Latin lowercase letters and digits, words joined by single hyphens. They appear in
 * the admin page's address and the bot's links (`e_<slug>`, at most 64 characters).
 */
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLUG_MIN = 3;
const SLUG_MAX = 50;
/** Taken by the admin page's own addresses (/admin/events/new). */
const RESERVED_SLUGS = new Set(["new"]);

export const MESSAGES = {
  required: "ይህ መስክ መሞላት አለበት።",
  tooLong: "በጣም ረጅም ነው፤ እባክዎ ያሳጥሩት።",
  date: "ትክክለኛ ቀን ያስገቡ።",
  time: "ትክክለኛ ሰዓት ያስገቡ (ለምሳሌ 09:30)።",
  endBeforeStart: "የመጨረሻው ቀን ከመጀመሪያው ቀን በኋላ መሆን አለበት።",
  endTooFar: "መርሐግብሩ ከሁለት ሳምንት በላይ ሊቆይ አይችልም፤ ቀኑን ያረጋግጡ።",
  photo: "የፎቶው አድራሻ ትክክል አይደለም። ፎቶውን እንደገና ይስቀሉ።",
  speakerNameNeeded: "ማዕረግ ወይም ፎቶ ካለ የተናጋሪው ስም ያስፈልጋል።",
  tooManyParts: "ንዑስ መርሐግብሮቹ በጣም ብዙ ናቸው።",
  partTooLong: "ከንዑስ መርሐግብሮቹ አንዱ በጣም ረጅም ነው።",
  tooManyItems: "ከሃያ በላይ መስመሮች መጨመር አይቻልም።",
  itemTooLong: "ከመስመሮቹ አንዱ በጣም ረጅም ነው (ከሦስት መቶ ፊደላት አይበልጥ)።",
  slugFormat: "በላቲን ትናንሽ ፊደላት (a–z)፣ በቁጥሮችና በሰረዝ (-) ብቻ ይጻፍ፤ ከሦስት እስከ ሃምሳ ፊደላት። ለምሳሌ፦ timket-exhibition",
  slugTaken: "ይህ የአድራሻ ስም ተይዟል፤ ሌላ ይምረጡ።",
} as const;

// ---------------------------------------------------------------------------
// Reading

/** The parts of a FormData the form readers use. */
export type FormSource = Pick<FormData, "get" | "getAll">;

/** List fields ("ይዘት", "ዓላማ"): one form field per line, in order; empty lines dropped. */
export function readLines(form: FormSource, name: string): string[] {
  return form
    .getAll(name)
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter(Boolean);
}

/** A FormData → EventFormInput, trimmed. */
export function readEventForm(form: FormSource): EventFormInput {
  const get = (name: string) => form.get(name);
  const text = (name: FormField) => {
    const v = get(name);
    return typeof v === "string" ? v.trim() : "";
  };
  const checked = (name: FormField) => get(name) === "on" || get(name) === "true";
  return {
    title: text("title"),
    shortTitle: text("shortTitle"),
    date: text("date"),
    endDate: text("endDate"),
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
    intro: text("intro"),
    content: readLines(form, "content"),
    goals: readLines(form, "goals"),
    liveUrl: text("liveUrl"),
    recordingUrl: text("recordingUrl"),
    showRsvpCount: checked("showRsvpCount"),
    published: checked("published"),
    note: text("note"),
  };
}

/** The new-program form: the slug too (lowercased, so "Timket" is not refused for a capital). */
export function readNewEventForm(form: FormSource): NewEventFormInput {
  const slug = form.get("slug");
  return { ...readEventForm(form), slug: typeof slug === "string" ? slug.trim().toLowerCase() : "" };
}

const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (d: GregorianDate) => `${d.year}-${pad(d.month)}-${pad(d.day)}`;

/** The form's starting values for a stored program. */
export function formFromEvent(e: {
  title: string;
  shortTitle: string;
  startsAt: Date | number;
  endDate: Date | null;
  startTimeConfirmed: boolean;
  venue: string | null;
  topic: string | null;
  topicSubtitle: string | null;
  speakerTitle: string | null;
  speakerName: string | null;
  speakerPhoto: string | null;
  parts: string[];
  intro: string | null;
  content: string[];
  goals: string[];
  liveUrl: string | null;
  recordingUrl: string | null;
  showRsvpCount: boolean;
  published: boolean;
  note: string | null;
}): EventFormInput {
  const a = toAddis(e.startsAt);
  return {
    title: e.title,
    shortTitle: e.shortTitle,
    date: isoDate(a),
    endDate: e.endDate ? isoDate(dateColumnToGregorian(e.endDate)) : "",
    time: `${pad(a.hour)}:${pad(a.minute)}`,
    startTimeConfirmed: e.startTimeConfirmed,
    venue: e.venue ?? "",
    topic: e.topic ?? "",
    topicSubtitle: e.topicSubtitle ?? "",
    speakerTitle: e.speakerTitle ?? "",
    speakerName: e.speakerName ?? "",
    speakerPhoto: e.speakerPhoto ?? "",
    parts: e.parts.join("\n"),
    intro: e.intro ?? "",
    content: [...e.content],
    goals: [...e.goals],
    liveUrl: e.liveUrl ?? "",
    recordingUrl: e.recordingUrl ?? "",
    showRsvpCount: e.showRsvpCount,
    published: e.published,
    note: e.note ?? "",
  };
}

/** A blank new program: published, at the usual 09:30 placeholder (time not confirmed). */
export function emptyNewEventForm(): NewEventFormInput {
  return {
    slug: "",
    title: "",
    shortTitle: "",
    date: "",
    endDate: "",
    time: "09:30",
    startTimeConfirmed: false,
    venue: "",
    topic: "",
    topicSubtitle: "",
    speakerTitle: "",
    speakerName: "",
    speakerPhoto: "",
    parts: "",
    intro: "",
    content: [],
    goals: [],
    liveUrl: "",
    recordingUrl: "",
    showRsvpCount: false,
    published: true,
    note: "",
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

/**
 * Live preview beside the last-day input, for the whole program:
 * "ሰኞ ጥር ፲ እና ማክሰኞ ጥር ፲፩ ቀን ፳፻፲፱ ዓ.ም". Null unless both days are valid and in order.
 */
export function rangePreview(date: string, endDate: string): string | null {
  const first = parseFormDate(date);
  const last = parseFormDate(endDate);
  if (!first || !last || gregorianToJdn(last) <= gregorianToJdn(first)) return null;
  return eventDateLong({ startsAt: addisInstant(first, 12), endDate: last });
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
  for (const [field, max] of Object.entries(MAX_LENGTH) as [keyof EventFormInput, number][]) {
    const value = input[field];
    if (typeof value === "string" && [...value].length > max) errors[field] = MESSAGES.tooLong;
  }

  const date = parseFormDate(input.date);
  if (!date) errors.date = input.date ? MESSAGES.date : MESSAGES.required;
  const time = parseFormTime(input.time);
  if (!time) errors.time = input.time ? MESSAGES.time : MESSAGES.required;

  // The last day: optional. The same day as the first means a one-day program.
  let endDate: GregorianDate | null = null;
  if (input.endDate) {
    endDate = parseFormDate(input.endDate);
    if (!endDate) errors.endDate = MESSAGES.date;
    else if (date) {
      const days = gregorianToJdn(endDate) - gregorianToJdn(date);
      if (days < 0) errors.endDate = MESSAGES.endBeforeStart;
      else if (days + 1 > MAX_PROGRAM_DAYS) errors.endDate = MESSAGES.endTooFar;
      else if (days === 0) endDate = null;
    }
  }

  if (input.speakerPhoto && !PHOTO_PATH.test(input.speakerPhoto)) errors.speakerPhoto = MESSAGES.photo;
  if ((input.speakerTitle || input.speakerPhoto) && !input.speakerName && !errors.speakerName) {
    errors.speakerName = MESSAGES.speakerNameNeeded;
  }

  const parts = splitParts(input.parts);
  if (parts.length > MAX_PARTS) errors.parts = MESSAGES.tooManyParts;
  else if (parts.some((p) => [...p].length > MAX_PART_LENGTH)) errors.parts = MESSAGES.partTooLong;

  const content = input.content.map((l) => l.trim()).filter(Boolean);
  const goals = input.goals.map((l) => l.trim()).filter(Boolean);
  for (const [field, list] of [["content", content], ["goals", goals]] as const) {
    if (list.length > MAX_LIST_ITEMS) errors[field] = MESSAGES.tooManyItems;
    else if (list.some((l) => [...l].length > MAX_LIST_ITEM_LENGTH)) errors[field] = MESSAGES.itemTooLong;
  }

  const links: Partial<Record<"liveUrl" | "recordingUrl", string | null>> = {};
  for (const field of ["liveUrl", "recordingUrl"] as const) {
    const r = validateMediaUrl(input[field]);
    if (r.ok) links[field] = r.url;
    else errors[field] = r.error;
  }

  if (Object.keys(errors).length > 0 || !date || !time) return { ok: false, errors };

  const orNull = (s: string) => s || null;
  return {
    ok: true,
    data: {
      title: input.title,
      shortTitle: input.shortTitle,
      startsAt: new Date(addisInstant(date, time.hour, time.minute)),
      endDate: endDate && gregorianToDateColumn(endDate),
      startTimeConfirmed: input.startTimeConfirmed,
      timeLabel: input.startTimeConfirmed ? `${ethiopianTimeLabel(time.hour, time.minute)} ጀምሮ` : null,
      venue: orNull(input.venue),
      topic: orNull(input.topic),
      topicSubtitle: orNull(input.topicSubtitle),
      speakerTitle: orNull(input.speakerTitle),
      speakerName: orNull(input.speakerName),
      speakerPhoto: orNull(input.speakerPhoto),
      parts,
      intro: orNull(input.intro),
      content,
      goals,
      liveUrl: links.liveUrl ?? null,
      recordingUrl: links.recordingUrl ?? null,
      showRsvpCount: input.showRsvpCount,
      published: input.published,
      note: orNull(input.note),
    },
  };
}

/** Whether a slug has the right form (uniqueness is checked against the database on save). */
export function slugError(slug: string): string | null {
  if (!slug) return MESSAGES.required;
  if (slug.length < SLUG_MIN || slug.length > SLUG_MAX || !SLUG_RE.test(slug)) return MESSAGES.slugFormat;
  if (RESERVED_SLUGS.has(slug)) return MESSAGES.slugTaken;
  return null;
}

export type NewEventValidation =
  | { ok: true; slug: string; data: EventUpdate }
  | { ok: false; errors: Partial<Record<FormField, string>> };

/** The new-program form: every field of validateEventForm, plus the slug. */
export function validateNewEventForm(input: NewEventFormInput): NewEventValidation {
  const result = validateEventForm(input);
  const slug = slugError(input.slug);
  if (!result.ok) return { ok: false, errors: slug ? { ...result.errors, slug } : result.errors };
  if (slug) return { ok: false, errors: { slug } };
  return { ok: true, slug: input.slug, data: result.data };
}

// ---------------------------------------------------------------------------
// Warnings (never block saving)

export interface WarningContext {
  /** The program as stored, before this edit; null for a new program */
  originalStartsAt: number | null;
  /** Reminders already sent for this program (ReminderLog rows) */
  remindersSent: number;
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

  // Most programs are on a Sunday, so another weekday is worth a second look (not an error).
  if (date && weekdayOf(date) !== 0) {
    warnings.push(`የመረጡት ቀን ${weekdayName(weekdayOf(date))} ነው እንጂ እሑድ አይደለም፤ ቀኑን ያረጋግጡ።`);
  }
  if (startsAt !== null && startsAt !== ctx.originalStartsAt) {
    if (ctx.remindersSent > 0) {
      warnings.push(
        "ለዚህ መርሐግብር ማሳሰቢያ አስቀድሞ ተልኳል። ቀኑን ወይም ሰዓቱን ከቀየሩ፣ የተላኩት ማሳሰቢያዎች የቀድሞውን ቀን ይዘዋል፤ የቀሩት ማሳሰቢያዎች በአዲሱ ቀን ይላካሉ።",
      );
    }
    if (startsAt < ctx.now) warnings.push("የመረጡት ቀን አልፏል።");
  }

  const allText = [input.title, input.shortTitle, input.venue, input.topic, input.topicSubtitle, input.speakerTitle, input.speakerName, input.parts, input.intro, ...input.content, ...input.goals].join("\n");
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
  "endDate",
  "startTimeConfirmed",
  "timeLabel",
  "venue",
  "topic",
  "topicSubtitle",
  "speakerTitle",
  "speakerName",
  "speakerPhoto",
  "parts",
  "intro",
  "content",
  "goals",
  "liveUrl",
  "recordingUrl",
  "showRsvpCount",
  "published",
  "note",
] as const;

/**
 * Fields in the audit log. "slug" appears only in the entry that created a program;
 * "monthName" and "monthPurpose" only in entries about a month theme; "gallery" (the photo count
 * before and after), "galleryCaption" and "galleryOrder" in entries about a program's photos.
 */
export type AuditField =
  | (typeof AUDIT_FIELDS)[number]
  | "slug"
  | "monthName"
  | "monthPurpose"
  | "gallery"
  | "galleryCaption"
  | "galleryOrder";

/** Labels for the audit log: the form's, plus the month theme's two fields. */
export const AUDIT_LABELS: Record<AuditField, string> = {
  ...FIELD_LABELS,
  monthName: "የወሩ ስያሜ",
  monthPurpose: "የወሩ ዓላማ",
  gallery: "ፎቶዎች",
  galleryCaption: "የፎቶ መግለጫ",
  galleryOrder: "የፎቶዎቹ ቅደም ተከተል ተቀይሯል",
};
export type AuditValue = string | boolean | string[] | null;

export interface AuditChange {
  field: AuditField;
  old: AuditValue;
  new: AuditValue;
}

function auditValue(field: AuditField, v: unknown): AuditValue {
  // endDate is a calendar date: keep only YYYY-MM-DD.
  if (v instanceof Date) return field === "endDate" ? v.toISOString().slice(0, 10) : v.toISOString();
  if (v === undefined || v === "") return null;
  if (Array.isArray(v)) return v.map(String);
  if (typeof v === "string" || typeof v === "boolean" || v === null) return v;
  return String(v);
}

type Audited = Record<(typeof AUDIT_FIELDS)[number], unknown>;

/** The fields that change, with old and new values as stored (JSON-safe). */
export function diffEvent(before: Audited, after: Audited): AuditChange[] {
  const changes: AuditChange[] = [];
  for (const field of AUDIT_FIELDS) {
    const oldValue = auditValue(field, before[field]);
    const newValue = auditValue(field, after[field]);
    if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) changes.push({ field, old: oldValue, new: newValue });
  }
  return changes;
}

/** The audit entry for a new program: its slug, then every field it was created with. */
export function creationChanges(slug: string, data: EventUpdate): AuditChange[] {
  const empty = Object.fromEntries(AUDIT_FIELDS.map((f) => [f, null])) as Audited;
  return [{ field: "slug", old: null, new: slug }, ...diffEvent(empty, data)];
}

/** Whether an audit entry is the one that created the program. */
export function isCreation(changes: readonly AuditChange[]): boolean {
  return changes.some((c) => c.field === "slug");
}

/** An audit value for people: dates on the Ethiopian calendar and clock, yes/no, lists. */
export function formatAuditValue(field: AuditField, value: AuditValue): string {
  if (field === "gallery" && typeof value === "string") return `${value} ፎቶዎች`;
  if (value === null || (Array.isArray(value) && value.length === 0)) return "(ባዶ)";
  if (typeof value === "boolean") return value ? "አዎ" : "አይ";
  if (Array.isArray(value)) return value.join(" · ");
  if (field === "startsAt") {
    const at = Date.parse(value);
    if (Number.isNaN(at)) return value;
    const { hour, minute } = toAddis(at);
    return `${formatEthiopianLong(at)} ${ethiopianTimeLabel(hour, minute)}`;
  }
  if (field === "endDate") {
    const d = parseFormDate(value.slice(0, 10));
    return d ? formatEthiopianLong(addisInstant(d, 12)) : value;
  }
  return value;
}
