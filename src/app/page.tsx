import { JourneyApp } from "@/components/JourneyApp";
import { VisitBeacon } from "@/components/VisitBeacon";
import { mapEvents } from "@/lib/events";
import { getJourney } from "@/lib/journey-data";

export default async function Home() {
  const { events, themes } = await getJourney();
  return (
    <>
      <JourneyApp events={mapEvents(events)} themes={themes} />
      <VisitBeacon />
    </>
  );
}
