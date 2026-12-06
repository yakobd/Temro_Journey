/**
 * Planning `npm run content:import`: what to write from reference/event-content.json into the
 * database. Pure; scripts/content-import.ts reads the database and applies the plan.
 *
 * Safe to run on production, any number of times:
 * - it only fills a field that is still empty (no intro, no lines, no theme name or purpose);
 * - it never fills a field that is in the audit log, so a field an admin cleared on purpose
 *   stays empty, and a field it filled once is never written again;
 * - it skips slugs the database does not have, with a warning;
 * - it never touches dates, titles or anything else.
 */

import type { AuditChange } from "./admin/event-form";
import type { EventContentFile } from "./event-content";
import type { MonthTheme } from "./month-themes";

export interface DbEventContent {
  id: number;
  slug: string;
  intro: string | null;
  content: string[];
  goals: string[];
}

export interface DbMonthTheme extends MonthTheme {
  month: number;
}

/** Fields already in the audit log, by program id and by month (edited by an admin, or imported before). */
export interface AuditedFields {
  events: Map<number, Set<string>>;
  months: Map<number, Set<string>>;
}

export interface EventFill {
  id: number;
  slug: string;
  data: { intro?: string; content?: string[]; goals?: string[] };
  changes: AuditChange[];
}

export interface MonthFill {
  month: number;
  /** Whether the MonthTheme row exists (update) or not (create) */
  exists: boolean;
  data: { name?: string; purpose?: string };
  changes: AuditChange[];
}

export interface ImportPlan {
  events: EventFill[];
  months: MonthFill[];
  /** Fields the file has but the database already has (or had) a value for: left alone */
  kept: string[];
  warnings: string[];
}

const EVENT_FIELDS = ["intro", "content", "goals"] as const;

/** The audit field names of a month theme's name and purpose. */
export const MONTH_AUDIT_FIELD = { name: "monthName", purpose: "monthPurpose" } as const;

const isEmpty = (v: string | null | string[]) => (Array.isArray(v) ? v.length === 0 : !v);

export function planContentImport(
  file: EventContentFile,
  dbEvents: readonly DbEventContent[],
  dbThemes: readonly DbMonthTheme[],
  audited: AuditedFields,
): ImportPlan {
  const plan: ImportPlan = { events: [], months: [], kept: [], warnings: [] };
  const bySlug = new Map(dbEvents.map((e) => [e.slug, e]));

  for (const [slug, entry] of file.events) {
    const row = bySlug.get(slug);
    if (!row) {
      plan.warnings.push(`No program "${slug}" in the database: skipped.`);
      continue;
    }
    const touched = audited.events.get(row.id) ?? new Set<string>();
    const fill: EventFill = { id: row.id, slug, data: {}, changes: [] };
    for (const field of EVENT_FIELDS) {
      const value = entry[field];
      if (isEmpty(value)) continue;
      if (!isEmpty(row[field]) || touched.has(field)) {
        plan.kept.push(`${slug}.${field}`);
        continue;
      }
      if (field === "intro") fill.data.intro = value as string;
      else fill.data[field] = [...(value as string[])];
      fill.changes.push({ field, old: field === "intro" ? null : [], new: value });
    }
    if (fill.changes.length > 0) plan.events.push(fill);
  }

  const themes = new Map(dbThemes.map((t) => [t.month, t]));
  for (const [month, theme] of file.monthThemes) {
    const row = themes.get(month);
    const touched = audited.months.get(month) ?? new Set<string>();
    const fill: MonthFill = { month, exists: row !== undefined, data: {}, changes: [] };
    for (const key of ["name", "purpose"] as const) {
      const value = theme[key];
      if (!value) continue;
      const field = MONTH_AUDIT_FIELD[key];
      if (row?.[key] || touched.has(field)) {
        plan.kept.push(`month ${month}.${key}`);
        continue;
      }
      fill.data[key] = value;
      fill.changes.push({ field, old: null, new: value });
    }
    if (fill.changes.length > 0) plan.months.push(fill);
  }

  return plan;
}

/** Audited fields from audit rows ({ eventId, month, changes }). */
export function auditedFields(rows: readonly { eventId: number | null; month: number | null; changes: unknown }[]): AuditedFields {
  const result: AuditedFields = { events: new Map(), months: new Map() };
  for (const row of rows) {
    const fields = Array.isArray(row.changes)
      ? row.changes.map((c) => (c && typeof c === "object" ? String((c as { field?: unknown }).field) : "")).filter(Boolean)
      : [];
    const [map, key] = row.eventId !== null ? [result.events, row.eventId] : [result.months, row.month];
    if (key === null) continue;
    const set = map.get(key) ?? new Set<string>();
    fields.forEach((f) => set.add(f));
    map.set(key, set);
  }
  return result;
}

/** Name in the audit log for what the import wrote. */
export const IMPORT_AUDIT_NAME = "ከይዘት ፋይሉ የገባ";
