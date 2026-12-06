"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getNextEvent, getStatus, type JubileeEvent } from "@/lib/events";
import type { MonthThemes } from "@/lib/month-themes";
import { reminderPlan } from "@/lib/reminders";
import { useNow } from "@/lib/use-now";
import { BottomSheet } from "./BottomSheet";
import { DEMO_MODE, DemoDateSlider } from "./DemoDateSlider";
import { EventPopup } from "./EventPopup";
import { JourneyMap, type JourneyMapHandle } from "./JourneyMap";
import { MapControls } from "./MapControls";
import { NavCard } from "./NavCard";
import { ReminderDialog } from "./ReminderDialog";

const DAY_MS = 86_400_000;
const ZOOM_STEP = 1.35;

interface Props {
  events: readonly JubileeEvent[];
  themes: MonthThemes;
}

/** The journey map page: map, nav card, controls, sheet, popup and reminder dialog. */
export function JourneyApp({ events, themes }: Props) {
  const realNow = useNow();
  const [demoDays, setDemoDays] = useState(0);
  const now = realNow === null ? null : realNow + demoDays * DAY_MS;

  const [openSlug, setOpenSlug] = useState<string | null>(null);
  // undefined: closed; null: "remind me" for the next event; string: a specific event.
  const [reminderFor, setReminderFor] = useState<string | null | undefined>(undefined);
  const [listOpen, setListOpen] = useState(false);

  const mapRef = useRef<JourneyMapHandle>(null);
  const navRef = useRef<HTMLElement>(null);
  const sheetRef = useRef<HTMLElement>(null);

  const statuses = useMemo(() => (now === null ? null : events.map((e) => getStatus(e, now, events))), [events, now]);
  const next = now === null ? undefined : getNextEvent(now, events);

  const openEvent = useCallback((slug: string) => {
    setOpenSlug(slug);
    mapRef.current?.flyToEvent(slug);
  }, []);

  const selectFromList = useCallback(
    (slug: string) => {
      if (innerWidth < 900) setListOpen(false);
      openEvent(slug);
    },
    [openEvent],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenSlug(null);
        setReminderFor(undefined);
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const openIndex = openSlug === null ? -1 : events.findIndex((e) => e.slug === openSlug);
  // The main button subscribes to everything; its dialog shows the next program that still has a reminder ahead.
  const reminderEvent =
    reminderFor === undefined
      ? undefined
      : reminderFor === null
        ? (now === null ? undefined : events.find((e) => reminderPlan(e, now).length > 0)) ?? next
        : events.find((e) => e.slug === reminderFor);

  return (
    <>
      <JourneyMap
        ref={mapRef}
        events={events}
        themes={themes}
        now={now}
        statuses={statuses}
        openSlug={openSlug}
        onSelect={openEvent}
        navRef={navRef}
        sheetRef={sheetRef}
      />

      <NavCard ref={navRef} next={next} now={now} />

      <MapControls
        navRef={navRef}
        onZoomIn={() => mapRef.current?.zoomCentered(ZOOM_STEP)}
        onZoomOut={() => mapRef.current?.zoomCentered(1 / ZOOM_STEP)}
        onLocate={() => mapRef.current?.home()}
      />

      <BottomSheet
        ref={sheetRef}
        events={events}
        statuses={statuses}
        now={now}
        listOpen={listOpen}
        onToggleList={() => setListOpen((open) => !open)}
        onSelect={selectFromList}
        onRemind={() => setReminderFor(null)}
      >
        {DEMO_MODE && (
          <DemoDateSlider
            days={demoDays}
            now={now}
            onChange={(days) => {
              setDemoDays(days);
              // As in the prototype, an open popup keeps the camera on its stop while sliding.
              if (openSlug) mapRef.current?.flyToEvent(openSlug);
            }}
            onCommit={() => mapRef.current?.home(500)}
          />
        )}
      </BottomSheet>

      {openIndex >= 0 && now !== null && statuses !== null && (
        <EventPopup
          event={events[openIndex]}
          total={events.length}
          status={statuses[openIndex]}
          now={now}
          onClose={() => setOpenSlug(null)}
          onRemind={(slug) => setReminderFor(slug)}
        />
      )}

      {reminderEvent && now !== null && (
        <ReminderDialog
          mode={reminderFor === null ? "all" : "event"}
          event={reminderEvent}
          now={now}
          onClose={() => setReminderFor(undefined)}
        />
      )}
    </>
  );
}
