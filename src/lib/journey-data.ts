/**
 * The public pages' data, cached. Saving on the admin page expires it at once
 * (updateTag(EVENTS_CACHE_TAG)), so the next request gets the change. Edits made elsewhere
 * (Prisma Studio, `npm run content:import`) show within 60 seconds: after that the next request
 * is served from the cache while a fresh copy loads in the background, so an edit shows on the
 * request after the one that triggers it.
 *
 * `stale` (how long the browser's router reuses the data without asking the server) must be at
 * least 5 minutes, or Next.js leaves the data out of the route's App Shell and flags it as
 * per-navigation data (docs/messages/instant-shell-url-data). Page loads and refreshes always
 * get the server's copy, so they still see edits within the 60 seconds.
 */

import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { EVENTS_CACHE_TAG, loadJourney } from "./event-source";

export async function getJourney() {
  "use cache";
  cacheLife({ stale: 300, revalidate: 60, expire: 3600 });
  cacheTag(EVENTS_CACHE_TAG);
  const { events, themes } = await loadJourney();
  return { events, themes };
}
