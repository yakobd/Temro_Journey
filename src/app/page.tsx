import { cacheLife } from "next/cache";
import { JourneyApp } from "@/components/JourneyApp";
import { loadPublishedEvents } from "@/lib/event-source";

/**
 * Published events, cached for 60 seconds. After that the next request is
 * served from the cache while a fresh copy is loaded in the background, so an
 * edit shows on the request after the one that triggers the refresh.
 */
async function getEvents() {
  "use cache";
  cacheLife({ stale: 60, revalidate: 60, expire: 3600 });
  const { events } = await loadPublishedEvents();
  return events;
}

export default async function Home() {
  const events = await getEvents();
  return <JourneyApp events={events} />;
}
