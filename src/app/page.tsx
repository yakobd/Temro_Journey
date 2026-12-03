import { JourneyApp } from "@/components/JourneyApp";
import { EVENTS } from "@/lib/events";

export default function Home() {
  // Milestone 3 will read these from Postgres instead of reference/events.json.
  return <JourneyApp events={EVENTS} />;
}
