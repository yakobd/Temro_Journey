/**
 * Month themes: each Ethiopian month of the jubilee has a theme ("የምሥጋና ወር") and a purpose,
 * shown as a ribbon on the program pages and under the month names on the map. Plain data and
 * pure helpers, safe for client components.
 */

import { ethiopianMonthName } from "./ethiopian-date";

export interface MonthTheme {
  /** e.g. "የያሬዳዊ ዝማሬ እና የዜማ ወር" */
  name: string | null;
  /** Why the month has this theme */
  purpose: string | null;
}

/** Month themes by Ethiopian month (1 = መስከረም … 13 = ጳጉሜ). A plain object, so it can go to the client. */
export type MonthThemes = Partial<Record<number, MonthTheme>>;

/** Ethiopian months a theme can be set for. */
export const ETHIOPIAN_MONTHS = Array.from({ length: 13 }, (_, i) => i + 1);

export function isEthiopianMonth(month: number): boolean {
  return Number.isInteger(month) && month >= 1 && month <= 13;
}

/** The theme's name for a month, or null when none is set. */
export function monthThemeName(themes: MonthThemes, month: number): string | null {
  return themes[month]?.name || null;
}

/** The ribbon on a program page: "ታኅሣሥ · የያሬዳዊ ዝማሬ እና የዜማ ወር" (just the month without a theme). */
export function monthRibbon(themes: MonthThemes, month: number): { title: string; purpose: string | null } {
  const name = monthThemeName(themes, month);
  const monthName = ethiopianMonthName(month);
  return { title: name ? `${monthName} · ${name}` : monthName, purpose: themes[month]?.purpose || null };
}
