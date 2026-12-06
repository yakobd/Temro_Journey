/**
 * reference/event-content.json: the program pages' text (intro, "ይዘት", "ዓላማ") and the month
 * themes, transcribed from the committee's planning document. It is loaded into the database
 * with `npm run content:import` (which only fills empty fields) and used as the offline fallback.
 *
 * Keys starting with "_" are notes for the committee and admins ("_readme", "_note",
 * "_unconfirmed"). They are dropped here, at every level, so they can never reach a page.
 * Only the known fields are read; anything else is ignored too.
 */

import rawFile from "../../reference/event-content.json";
import { isEthiopianMonth, type MonthTheme, type MonthThemes } from "./month-themes";

/** One program's page text. */
export interface ContentEntry {
  intro: string | null;
  content: string[];
  goals: string[];
}

export interface EventContentFile {
  /** Month themes that have a name or a purpose (null entries are left out) */
  monthThemes: Map<number, MonthTheme>;
  /** Page text by program slug */
  events: Map<string, ContentEntry>;
}

const isPrivate = (key: string) => key.startsWith("_");

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function optionalText(v: unknown, where: string): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") throw new Error(`event-content.json: ${where} must be text or null`);
  return v.trim() || null;
}

function lines(v: unknown, where: string): string[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) {
    throw new Error(`event-content.json: ${where} must be a list of texts`);
  }
  return (v as string[]).map((x) => x.trim()).filter(Boolean);
}

/** Parse and check the file; "_" keys and unknown fields are dropped. Throws with the place of a mistake. */
export function parseEventContent(raw: unknown): EventContentFile {
  if (!isObject(raw)) throw new Error("event-content.json: expected an object");
  const monthThemes = new Map<number, MonthTheme>();
  const events = new Map<string, ContentEntry>();

  const themes = raw.monthThemes ?? {};
  if (!isObject(themes)) throw new Error("event-content.json: monthThemes must be an object");
  for (const [key, value] of Object.entries(themes)) {
    if (isPrivate(key)) continue;
    const month = Number(key);
    if (!/^\d+$/.test(key) || !isEthiopianMonth(month)) {
      throw new Error(`event-content.json: monthThemes key "${key}" must be an Ethiopian month, 1 to 13`);
    }
    if (value === null) continue;
    if (!isObject(value)) throw new Error(`event-content.json: monthThemes.${key} must be an object or null`);
    const theme = {
      name: optionalText(value.name, `monthThemes.${key}.name`),
      purpose: optionalText(value.purpose, `monthThemes.${key}.purpose`),
    };
    if (theme.name || theme.purpose) monthThemes.set(month, theme);
  }

  const list = raw.events ?? {};
  if (!isObject(list)) throw new Error("event-content.json: events must be an object");
  for (const [slug, value] of Object.entries(list)) {
    if (isPrivate(slug)) continue;
    if (!isObject(value)) throw new Error(`event-content.json: events.${slug} must be an object`);
    events.set(slug, {
      intro: optionalText(value.intro, `events.${slug}.intro`),
      content: lines(value.content, `events.${slug}.content`),
      goals: lines(value.goals, `events.${slug}.goals`),
    });
  }

  return { monthThemes, events };
}

/** The committed file, parsed (for the import script, the offline fallback and tests). */
export function eventContentFromJson(): EventContentFile {
  return parseEventContent(rawFile);
}

/** The file's month themes as the pages use them. */
export function monthThemesFromJson(): MonthThemes {
  return Object.fromEntries(eventContentFromJson().monthThemes);
}
