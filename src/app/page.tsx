import { cacheLife, cacheTag } from "next/cache";
import { JourneyApp } from "@/components/JourneyApp";
import { EVENTS_CACHE_TAG, loadPublishedEvents } from "@/lib/event-source";

/**
 * Published events. Saving a program on the admin page expires them at once
 * (updateTag(EVENTS_CACHE_TAG)), so the next request gets the change. Edits
 * made elsewhere (Prisma Studio) show within 60 seconds: after that the next
 * request is served from the cache while a fresh copy loads in the
 * background, so an edit shows on the request after the one that triggers it.
 *
 * `stale` (how long the browser's router reuses the data without asking the
 * server) must be at least 5 minutes, or Next.js leaves the data out of the
 * route's App Shell and flags it as per-navigation data
 * (docs/messages/instant-shell-url-data). Page loads and refreshes always get
 * the server's copy, so they still see edits within the 60 seconds.
 */
async function getEvents() {
  "use cache";
  cacheLife({ stale: 300, revalidate: 60, expire: 3600 });
  cacheTag(EVENTS_CACHE_TAG);
  const { events } = await loadPublishedEvents();
  return events;
}

export default async function Home() {
  const events = await getEvents();
  return <JourneyApp events={events} />;
}
