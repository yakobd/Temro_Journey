/**
 * Server-side loading of events for the pages. Reads published events from
 * the database; if the database cannot be reached (or has no events yet),
 * falls back to reference/events.json so the site still renders.
 */

import { getPrisma } from "./db";
import { eventsFromJson } from "./events-json";
import { toJubileeEvents, type JubileeEvent } from "./events";

export type EventSourceName = "database" | "events.json";

/** Cache tag of the published events on the map; the admin page expires it on save. */
export const EVENTS_CACHE_TAG = "events";

/** Short reason for a log line. Prisma messages start with a multi-line call-site preview, so prefer the error code. */
function describeError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const code = (err as { code?: unknown }).code;
  if (typeof code === "string" && code) return code;
  const lines = err.message.split("\n").map((l) => l.trim()).filter(Boolean);
  return lines[lines.length - 1] ?? err.name;
}

export async function loadPublishedEvents(): Promise<{ events: JubileeEvent[]; source: EventSourceName }> {
  try {
    const rows = await getPrisma().event.findMany({
      where: { published: true },
      orderBy: { startsAt: "asc" },
    });
    if (rows.length > 0) return { events: toJubileeEvents(rows), source: "database" };
    console.warn("[events] No published events in the database (not seeded yet?); using reference/events.json.");
  } catch (err) {
    console.warn(`[events] Database unreachable, using reference/events.json instead (${describeError(err)}).`);
  }
  return { events: eventsFromJson(), source: "events.json" };
}
