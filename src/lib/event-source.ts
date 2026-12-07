/**
 * Server-side loading of what the public pages show: the published programs (in date order,
 * numbered) and the month themes. Reads the database; if it cannot be reached (or has no
 * programs yet), falls back to reference/events.json and reference/event-content.json so the
 * site still renders.
 */

import { getPrisma } from "./db";
import { eventContentFromJson } from "./event-content";
import { eventsFromJson } from "./events-json";
import { toJubileeEvents, type JubileeEvent } from "./events";
import type { MonthThemes } from "./month-themes";

export type EventSourceName = "database" | "events.json";

/**
 * Cache tag of the public pages' data (programs and month themes); the admin page expires it
 * on every save.
 */
export const EVENTS_CACHE_TAG = "events";

export interface Journey {
  /** Published programs, in date order, numbered 1, 2, 3… */
  events: JubileeEvent[];
  themes: MonthThemes;
  source: EventSourceName;
}

/** Short reason for a log line. Prisma messages start with a multi-line call-site preview, so prefer the error code. */
function describeError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const code = (err as { code?: unknown }).code;
  if (typeof code === "string" && code) return code;
  const lines = err.message.split("\n").map((l) => l.trim()).filter(Boolean);
  return lines[lines.length - 1] ?? err.name;
}

/** The offline copy: events.json's programs with event-content.json's page text and themes. */
export function journeyFromJson(): Journey {
  const content = eventContentFromJson();
  const events = eventsFromJson().map((e) => {
    const c = content.events.get(e.slug);
    return c ? { ...e, intro: c.intro, content: [...c.content], goals: [...c.goals] } : e;
  });
  return { events, themes: Object.fromEntries(content.monthThemes), source: "events.json" };
}

export async function loadJourney(): Promise<Journey> {
  try {
    const db = getPrisma();
    const [rows, themeRows] = await Promise.all([
      db.event.findMany({
        where: { published: true },
        orderBy: { startsAt: "asc" },
        include: {
          photos: { orderBy: [{ position: "asc" }, { id: "asc" }], select: { path: true, thumbPath: true, width: true, height: true, caption: true } },
          _count: { select: { rsvps: true } },
        },
      }),
      db.monthTheme.findMany(),
    ]);
    if (rows.length > 0) {
      const themes: MonthThemes = Object.fromEntries(themeRows.map((t) => [t.month, { name: t.name, purpose: t.purpose }]));
      // The "እገኛለሁ" count is public only where the committee chose to show it.
      const records = rows.map(({ _count, ...row }) => ({ ...row, rsvpCount: row.showRsvpCount ? _count.rsvps : null }));
      return { events: toJubileeEvents(records), themes, source: "database" };
    }
    console.warn("[events] No published events in the database (not seeded yet?); using reference/events.json.");
  } catch (err) {
    console.warn(`[events] Database unreachable, using reference/events.json instead (${describeError(err)}).`);
  }
  return journeyFromJson();
}

/** Slugs as stored: lowercase words joined by hyphens. */
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Whether a program page exists, checked before rendering (src/proxy.ts) so a missing one
 * gets a real 404 status. true / false from the database; null when the database cannot say
 * (unreachable, or no programs yet): then the page decides, from its fallback data.
 */
export async function programPageExists(slug: string): Promise<boolean | null> {
  if (!SLUG_RE.test(slug)) return false;
  try {
    const db = getPrisma();
    if (await db.event.findFirst({ where: { slug, published: true }, select: { id: true } })) return true;
    return (await db.event.count({ where: { published: true } })) > 0 ? false : null;
  } catch {
    return null;
  }
}
