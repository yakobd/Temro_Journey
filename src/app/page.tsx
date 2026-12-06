import { JourneyApp } from "@/components/JourneyApp";
import { getJourney } from "@/lib/journey-data";

export default async function Home() {
  const { events, themes } = await getJourney();
  return <JourneyApp events={events} themes={themes} />;
}
