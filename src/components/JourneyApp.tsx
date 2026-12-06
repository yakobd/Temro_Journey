"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getNextEvent, getStatus, type JubileeEvent } from "@/lib/events";
import { isWide, type MapInsets } from "@/lib/map-layout";
import type { MonthThemes } from "@/lib/month-themes";
import { toggleNavExpanded, useNavExpanded } from "@/lib/nav-expanded";
import { reminderPlan } from "@/lib/reminders";
import { SHEET_SHOWN, isSheetHidden, nextSheetState, sheetReturnDelay, type SheetEvent } from "@/lib/sheet-visibility";
import { useNow } from "@/lib/use-now";
import { BottomSheet } from "./BottomSheet";
import { DEMO_MODE, DemoDateSlider } from "./DemoDateSlider";
import { EventPopup } from "./EventPopup";
import { JourneyMap, type JourneyMapHandle, type MapMove } from "./JourneyMap";
import { MapControls } from "./MapControls";
import { NavCard } from "./NavCard";
import { ReminderDialog } from "./ReminderDialog";

const DAY_MS = 86_400_000;
const ZOOM_STEP = 1.35;

interface Props {
  events: readonly JubileeEvent[];
  themes: MonthThemes;
}

/**
 * The phone sheet's peek-bar behaviour (src/lib/sheet-visibility.ts), with its return timer.
 * `blocked`: an event popup or the reminder dialog is open, so the sheet stays.
 */
function useSheetVisibility(blocked: boolean) {
  const [state, setState] = useState(SHEET_SHOWN);
  const blockedRef = useRef(blocked);
  useEffect(() => {
    blockedRef.current = blocked;
  }, [blocked]);

  const dispatch = useCallback((event: SheetEvent) => {
    const env = { blocked: blockedRef.current, wide: isWide(innerWidth) };
    setState((s) => nextSheetState(s, event, env));
  }, []);

  useEffect(() => {
    const delay = sheetReturnDelay(state, performance.now());
    if (delay === null) return;
    const timer = setTimeout(() => dispatch({ type: "timer", at: performance.now() }), delay);
    return () => clearTimeout(timer);
  }, [state, dispatch]);

  // Turning a phone into a wide screen brings back the floating panel.
  useEffect(() => {
    const onResize = () => {
      if (isWide(innerWidth)) dispatch({ type: "show" });
    };
    addEventListener("resize", onResize);
    return () => removeEventListener("resize", onResize);
  }, [dispatch]);

  return {
    hidden: isSheetHidden(state, { blocked, wide: false }),
    /** Put away by the user (the handle), not just out of the way while the map moves. */
    away: state.hidden && state.by === "user",
    dispatch,
  };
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
  const navExpanded = useNavExpanded();

  const mapRef = useRef<JourneyMapHandle>(null);
  const navRef = useRef<HTMLElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const peekRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  // Stop cards change side when the controls move over them.
  const relayoutMap = useCallback(() => mapRef.current?.relayout(), []);

  const statuses = useMemo(() => (now === null ? null : events.map((e) => getStatus(e, now, events))), [events, now]);
  const next = now === null ? undefined : getNextEvent(now, events);

  const openIndex = openSlug === null ? -1 : events.findIndex((e) => e.slug === openSlug);
  // The main button subscribes to everything; its dialog shows the next program that still has a reminder ahead.
  const reminderEvent =
    reminderFor === undefined
      ? undefined
      : reminderFor === null
        ? (now === null ? undefined : events.find((e) => reminderPlan(e, now).length > 0)) ?? next
        : events.find((e) => e.slug === reminderFor);

  const sheet = useSheetVisibility(openIndex >= 0 || reminderEvent !== undefined);
  const { dispatch: sheetDispatch } = sheet;

  // Where the cards rest: the sheet counts at full height unless the user put it away, because
  // a sheet hidden only while the map moves comes back by itself.
  // (Updated in the layout effect below, before anything measures.)
  const sheetAwayRef = useRef(false);
  const getInsets = useCallback((): MapInsets => {
    const resting = sheetAwayRef.current ? peekRef.current : sheetRef.current;
    return {
      width: innerWidth,
      height: innerHeight,
      navBottom: navRef.current?.getBoundingClientRect().bottom ?? 0,
      sheetTop: innerHeight - (resting?.offsetHeight ?? 0),
    };
  }, []);

  // When the cards change size, keep "you are here" and the next stop out from under them.
  const layoutKey = `${navExpanded ? "expanded" : "compact"}-${sheet.away ? "away" : "sheet"}`;
  const lastInsets = useRef<MapInsets | null>(null);
  useLayoutEffect(() => {
    sheetAwayRef.current = sheet.away;
    const before = lastInsets.current;
    lastInsets.current = getInsets();
    if (before) mapRef.current?.keepInView(before);
  }, [layoutKey, sheet.away, getInsets]);
  useEffect(() => {
    const onResize = () => {
      lastInsets.current = getInsets();
    };
    addEventListener("resize", onResize);
    return () => removeEventListener("resize", onResize);
  }, [getInsets]);

  const watchedCards = useMemo(() => [navRef, sheetRef, peekRef], []);

  const onUserMove = useCallback(
    (move: MapMove) => {
      const at = performance.now();
      if (move === "start") sheetDispatch({ type: "mapMoveStart" });
      else if (move === "end") sheetDispatch({ type: "mapMoveEnd", at });
      else sheetDispatch({ type: "mapWheel", at });
    },
    [sheetDispatch],
  );

  const openEvent = useCallback((slug: string) => {
    setOpenSlug(slug);
    mapRef.current?.flyToEvent(slug);
  }, []);

  const selectFromList = useCallback(
    (slug: string) => {
      if (!isWide(innerWidth)) setListOpen(false);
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
        getInsets={getInsets}
        onUserMove={onUserMove}
        controlsRef={controlsRef}
      />

      <NavCard ref={navRef} next={next} now={now} expanded={navExpanded} onToggle={toggleNavExpanded} />

      <MapControls
        getInsets={getInsets}
        watch={watchedCards}
        layoutKey={layoutKey}
        elementRef={controlsRef}
        onMoved={relayoutMap}
        onZoomIn={() => mapRef.current?.zoomCentered(ZOOM_STEP)}
        onZoomOut={() => mapRef.current?.zoomCentered(1 / ZOOM_STEP)}
        onLocate={() => mapRef.current?.home()}
      />

      <BottomSheet
        ref={sheetRef}
        peekRef={peekRef}
        events={events}
        statuses={statuses}
        now={now}
        listOpen={listOpen}
        onToggleList={() => setListOpen((open) => !open)}
        onSelect={selectFromList}
        onRemind={() => setReminderFor(null)}
        hidden={sheet.hidden}
        onHide={() => sheetDispatch({ type: "hide" })}
        onShow={() => sheetDispatch({ type: "show" })}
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
