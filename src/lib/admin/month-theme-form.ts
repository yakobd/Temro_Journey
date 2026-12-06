/**
 * The admin page's month theme form: reading, validation and the audit diff. Pure, and safe for
 * client components.
 */

import { isEthiopianMonth, type MonthTheme } from "../month-themes";
import type { AuditChange } from "./event-form";
import { MESSAGES, type FormSource } from "./event-form";

export interface MonthThemeInput {
  name: string;
  purpose: string;
}

export type MonthThemeField = keyof MonthThemeInput;

export const MONTH_THEME_LABELS: Record<MonthThemeField, string> = {
  name: "የወሩ ስያሜ",
  purpose: "የወሩ ዓላማ",
};

const MAX_LENGTH: Record<MonthThemeField, number> = { name: 80, purpose: 300 };

export function readMonthThemeForm(form: FormSource): MonthThemeInput {
  const text = (name: MonthThemeField) => {
    const v = form.get(name);
    return typeof v === "string" ? v.trim() : "";
  };
  return { name: text("name"), purpose: text("purpose") };
}

export function formFromMonthTheme(theme: MonthTheme | null | undefined): MonthThemeInput {
  return { name: theme?.name ?? "", purpose: theme?.purpose ?? "" };
}

export type MonthThemeValidation =
  | { ok: true; data: MonthTheme }
  | { ok: false; errors: Partial<Record<MonthThemeField, string>> };

/** Both fields are optional; an empty one is stored as null. */
export function validateMonthTheme(input: MonthThemeInput): MonthThemeValidation {
  const errors: Partial<Record<MonthThemeField, string>> = {};
  for (const field of ["name", "purpose"] as const) {
    if ([...input[field]].length > MAX_LENGTH[field]) errors[field] = MESSAGES.tooLong;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, data: { name: input.name || null, purpose: input.purpose || null } };
}

/** Changed fields, as audit entries ("monthName", "monthPurpose"). */
export function diffMonthTheme(before: MonthTheme | null, after: MonthTheme): AuditChange[] {
  const changes: AuditChange[] = [];
  const pairs = [
    ["monthName", before?.name ?? null, after.name],
    ["monthPurpose", before?.purpose ?? null, after.purpose],
  ] as const;
  for (const [field, oldValue, newValue] of pairs) {
    if ((oldValue || null) !== (newValue || null)) changes.push({ field, old: oldValue || null, new: newValue || null });
  }
  return changes;
}

/** The month from the form's hidden field, or null if it is not 1–13. */
export function parseMonth(value: unknown): number | null {
  const month = typeof value === "string" && /^\d{1,2}$/.test(value) ? Number(value) : NaN;
  return isEthiopianMonth(month) ? month : null;
}
