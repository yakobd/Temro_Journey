/**
 * What a program page shows, from the published programs (in date order, numbered) and the
 * month themes. Pure: the page loads the data, this decides what goes on it.
 */

import { eventDateLong } from "./event-display";
import type { JubileeEvent } from "./events";
import { monthRibbon, monthThemeName, type MonthThemes } from "./month-themes";

export interface EventPageData {
  event: JubileeEvent;
  /** Number of published programs ("ማረፊያ ፭ ከ፲፬") */
  total: number;
  previous: JubileeEvent | null;
  next: JubileeEvent | null;
  /** The month ribbon at the top, from the month of the (first) day */
  ribbon: { title: string; purpose: string | null };
  /** Whether there is an intro, "ይዘት" or "ዓላማ"; without any, the page says "ዝርዝሩ በቅርቡ ይገለጻል" */
  hasDetails: boolean;
}

/** Shown when a program has no intro, content or goals yet. */
export const DETAILS_TBA = "ዝርዝሩ በቅርቡ ይገለጻል";

/**
 * The page for `slug`, or null when it is not among the published programs (an unknown or
 * unpublished program has no page: 404). `published` must be the published programs only,
 * in date order, as toJubileeEvents gives them.
 */
export function eventPageData(published: readonly JubileeEvent[], themes: MonthThemes, slug: string): EventPageData | null {
  const i = published.findIndex((e) => e.slug === slug);
  if (i < 0) return null;
  const event = published[i];
  return {
    event,
    total: published.length,
    previous: published[i - 1] ?? null,
    next: published[i + 1] ?? null,
    ribbon: monthRibbon(themes, event.ec.month),
    hasDetails: Boolean(event.intro) || event.content.length > 0 || event.goals.length > 0,
  };
}

/** Page title: "የጥምቀት ዐውደ ርእይ · ተምሮ 80". */
export function eventPageTitle(e: Pick<JubileeEvent, "title">): string {
  return `${e.title} · ተምሮ 80`;
}

const MAX_DESCRIPTION = 200;

/** Share description: the date, the month theme, then the intro (cut to fit a link preview). */
export function eventPageDescription(e: JubileeEvent, themes: MonthThemes): string {
  const theme = monthThemeName(themes, e.ec.month);
  const head = [eventDateLong(e), theme].filter(Boolean).join(" · ");
  const text = e.intro ? `${head}። ${e.intro}` : `${head}። የተምሮ ማስተማር ሰንበት ትምህርት ቤት የ80ኛ ዓመት በዓል መርሐግብር።`;
  const chars = [...text];
  return chars.length <= MAX_DESCRIPTION ? text : `${chars.slice(0, MAX_DESCRIPTION - 1).join("").trimEnd()}…`;
}
