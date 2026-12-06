"use client";

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type Ref,
  type RefObject,
} from "react";
import { daysUntil, ethiopianMonthName } from "@/lib/ethiopian-date";
import { getNextEvent, journeyProgress, type EventStatus, type JubileeEvent } from "@/lib/events";
import { MAP_BACKGROUND_SVG } from "@/lib/map-art";
import { areaCentre, cardOnLeft, pointsInside, visibleArea, type MapInsets, type Rect } from "@/lib/map-layout";
import { monthThemeName, type MonthThemes } from "@/lib/month-themes";
import { ROUTE_LENGTH, ROUTE_PATH, WORLD_H, WORLD_W, headingAt, labelBeside, pointAt, type Point } from "@/lib/route";
import { MAP_DRAG_THRESHOLD_PX } from "@/lib/sheet-visibility";
import { StopPin } from "./StopPin";
import { YouAreHere } from "./YouAreHere";
import styles from "./JourneyMap.module.css";

/** How far (world units) the camera may show past the world's edge. */
const MARGIN = 520;
const MAX_ZOOM = 2.6;
/** Below this zoom the month labels hide. */
const LABELS_MIN_ZOOM = 0.45;
/** Below this zoom the month themes under the month names hide (no room for them). */
const THEMES_MIN_ZOOM = 0.75;
/** Below this zoom pin cards show the title only (except the next stop). */
const COMPACT_ZOOM = 0.5;
/** "You are here" and the next stop count as in view this far (px) inside the visible area. */
const IN_VIEW_MARGIN = 24;
/** Long enough to cover the whole route in a dash pattern. */
const DASH_FILL = Math.ceil(ROUTE_LENGTH * 2);

export interface JourneyMapHandle {
  /** Fly the camera to an event's pin. */
  flyToEvent: (slug: string) => void;
  /** Fly to show "you are here" and the next stop (the locate button). */
  home: (ms?: number) => void;
  /** Zoom around the centre of the visible map area. */
  zoomCentered: (factor: number) => void;
  /**
   * After the cards changed size (nav card expanded, sheet brought back): if "you are here"
   * and the next stop were in view before and would now be behind a card, fly home.
   */
  keepInView: (before: MapInsets) => void;
  /** Lay the pins out again (the map controls moved, so cards may need to change side). */
  relayout: () => void;
}

/** What the user is doing to the map: a drag or pinch starting or ending, or one wheel step. */
export type MapMove = "start" | "end" | "wheel";

interface Props {
  events: readonly JubileeEvent[];
  /** Month themes, shown under the month names when zoomed in far enough */
  themes: MonthThemes;
  /** Current (or demo) time; null until the client clock is available. */
  now: number | null;
  /** Status per event, index-aligned with `events`; null until `now` is known. */
  statuses: readonly EventStatus[] | null;
  /** Slug of the event whose popup is open. */
  openSlug: string | null;
  onSelect: (slug: string) => void;
  /** Where the nav card and bottom sheet rest, to find the visible map area between them. */
  getInsets: () => MapInsets;
  /** The user drags, pinches or wheels the map (the sheet gets out of the way). */
  onUserMove?: (move: MapMove) => void;
  /** The zoom and locate buttons: stop cards never sit under them. */
  controlsRef?: RefObject<HTMLElement | null>;
  ref?: Ref<JourneyMapHandle>;
}

interface Camera {
  x: number;
  y: number;
  k: number;
}

const minZoom = () => Math.max(0.4, innerWidth / (WORLD_W + 2 * MARGIN), innerHeight / (WORLD_H + 2 * MARGIN));
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const homeZoom = () => (innerWidth < 600 ? 0.62 : 0.9);

/**
 * The full-screen street map with the route, month labels, stop pins and the
 * you-are-here dot. Pan with drag, zoom with pinch or wheel. The camera is
 * applied directly to the DOM (no React re-render per frame), as in the prototype.
 */
export function JourneyMap({ events, themes, now, statuses, openSlug, onSelect, getInsets, onUserMove, controlsRef, ref }: Props) {
  // Positions in world units: one per pin, one per month label.
  const geometry = useMemo(() => {
    const t0 = events[0].startsAt;
    const t1 = events[events.length - 1].startsAt;
    const frac = (t: number) => Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
    const pins = events.map((e) => pointAt(frac(e.startsAt)));
    const months = [...new Set(events.map((e) => e.ec.month))];
    const labels = months.map((m) => {
      const inMonth = events.filter((e) => e.ec.month === m);
      const f = (frac(inMonth[0].startsAt) + frac(inMonth[inMonth.length - 1].startsAt)) / 2;
      return { ...labelBeside(f, ethiopianMonthName(m)), theme: monthThemeName(themes, m) };
    });
    return { pins, labels };
  }, [events, themes]);

  const mapRef = useRef<HTMLDivElement>(null);
  const camGroupRef = useRef<SVGGElement>(null);
  const pastRef = useRef<SVGPathElement>(null);
  const aheadRef = useRef<SVGPathElement>(null);
  const youRef = useRef<HTMLDivElement>(null);
  const coneRef = useRef<HTMLSpanElement>(null);
  const labelEls = useRef<(HTMLDivElement | null)[]>([]);
  const pinEls = useRef<(HTMLButtonElement | null)[]>([]);

  const cam = useRef<Camera>({ x: 0, y: 0, k: 1 });
  const you = useRef<Point>(pointAt(0));
  const nowRef = useRef<number | null>(null);
  const ready = useRef(false);
  const anim = useRef(0);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; mx: number; my: number } | null>(null);
  /** Where the current drag began, and whether it has moved past the tap threshold. */
  const gesture = useRef<{ x: number; y: number; moving: boolean } | null>(null);

  /** Keep the camera inside the world plus margin. */
  const clampCamera = useCallback(() => {
    const c = cam.current;
    if (c.k < minZoom()) c.k = minZoom();
    c.x = Math.min(MARGIN * c.k, Math.max(innerWidth - (WORLD_W + MARGIN) * c.k, c.x));
    c.y = Math.min(MARGIN * c.k, Math.max(innerHeight - (WORLD_H + MARGIN) * c.k, c.y));
  }, []);

  /** Apply the camera to the map and every overlay element. */
  const place = useCallback(() => {
    clampCamera();
    const c = cam.current;
    camGroupRef.current?.setAttribute("transform", `translate(${c.x},${c.y}) scale(${c.k})`);
    const toScreen = (p: Point) => `translate(${p.x * c.k + c.x}px,${p.y * c.k + c.y}px)`;

    geometry.labels.forEach((label, i) => {
      const el = labelEls.current[i];
      if (!el) return;
      el.style.transform = `${toScreen(label)} translate(-50%,-50%)`;
      el.hidden = c.k < LABELS_MIN_ZOOM;
      el.toggleAttribute("data-themes", c.k >= THEMES_MIN_ZOOM);
    });

    // Writes first, then all reads, then the flips: one layout per frame, not one per pin.
    const compact = c.k < COMPACT_ZOOM;
    geometry.pins.forEach((p, i) => {
      const el = pinEls.current[i];
      if (!el) return;
      el.style.transform = toScreen(p);
      el.toggleAttribute("data-compact", compact);
    });
    const ctrl = controlsRef?.current;
    const controls: Rect | null = ctrl && ctrl.getAttribute("data-layout") !== "hidden" ? ctrl.getBoundingClientRect() : null;
    const flips = geometry.pins.map((p, i) => {
      const el = pinEls.current[i];
      const card = el?.lastElementChild;
      const sx = p.x * c.k + c.x;
      const sy = p.y * c.k + c.y;
      if (!(card instanceof HTMLElement)) return sx > innerWidth - 200;
      // Its gap from the pin is the same on either side (CSS left on the right, right on the left).
      const gap = el!.hasAttribute("data-flip") ? -card.offsetLeft - card.offsetWidth : card.offsetLeft;
      const top = sy + card.offsetTop;
      return cardOnLeft(sx, { gap, width: card.offsetWidth, top, bottom: top + card.offsetHeight }, innerWidth, controls);
    });
    geometry.pins.forEach((_, i) => pinEls.current[i]?.toggleAttribute("data-flip", flips[i]));

    if (youRef.current) youRef.current.style.transform = toScreen(you.current);
  }, [clampCamera, geometry, controlsRef]);

  /** Screen point at the centre of the map area left visible by the nav card and sheet. */
  const viewCentre = useCallback(() => areaCentre(visibleArea(getInsets())), [getInsets]);

  const fly = useCallback(
    (wx: number, wy: number, k: number, ms = 650) => {
      cancelAnimationFrame(anim.current);
      const v = viewCentre();
      const from = { ...cam.current };
      const to = { k, x: v.cx - wx * k, y: v.cy - wy * k };
      const start = performance.now();
      const duration = reducedMotion() ? 1 : ms;
      const step = (t: number) => {
        let u = Math.min(1, (t - start) / duration);
        u = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2; // ease in-out
        cam.current = {
          x: from.x + (to.x - from.x) * u,
          y: from.y + (to.y - from.y) * u,
          k: from.k + (to.k - from.k) * u,
        };
        place();
        if (u < 1) anim.current = requestAnimationFrame(step);
      };
      anim.current = requestAnimationFrame(step);
    },
    [place, viewCentre],
  );

  const zoomAt = useCallback(
    (factor: number, sx: number, sy: number) => {
      const c = cam.current;
      const k = Math.min(MAX_ZOOM, Math.max(minZoom(), c.k * factor));
      cam.current = { x: sx - ((sx - c.x) * k) / c.k, y: sy - ((sy - c.y) * k) / c.k, k };
      place();
    },
    [place],
  );

  /** World point midway between you and the next stop (or the finale when the journey is over). */
  const homeTarget = useCallback(
    (t: number): Point => {
      const next = getNextEvent(t, events);
      if (!next) return geometry.pins[geometry.pins.length - 1];
      const p = geometry.pins[events.indexOf(next)];
      return { x: (you.current.x + p.x) / 2, y: (you.current.y + p.y) / 2 };
    },
    [events, geometry],
  );

  /** "You are here" and the next stop (or the finale), in screen pixels. */
  const homePointsOnScreen = useCallback(
    (t: number): Point[] => {
      const next = getNextEvent(t, events);
      const target = next ? geometry.pins[events.indexOf(next)] : geometry.pins[geometry.pins.length - 1];
      const c = cam.current;
      return [you.current, target].map((p) => ({ x: p.x * c.k + c.x, y: p.y * c.k + c.y }));
    },
    [events, geometry],
  );

  useImperativeHandle(
    ref,
    () => ({
      flyToEvent(slug) {
        const i = events.findIndex((e) => e.slug === slug);
        if (i < 0) return;
        const p = geometry.pins[i];
        fly(p.x, p.y, Math.max(cam.current.k, 1));
      },
      home(ms) {
        if (nowRef.current === null) return;
        const p = homeTarget(nowRef.current);
        fly(p.x, p.y, homeZoom(), ms);
      },
      zoomCentered(factor) {
        const v = viewCentre();
        zoomAt(factor, v.cx, v.cy);
      },
      relayout() {
        if (ready.current) place();
      },
      keepInView(before) {
        if (nowRef.current === null || !ready.current) return;
        const points = homePointsOnScreen(nowRef.current);
        const wasInView = pointsInside(points, visibleArea(before), IN_VIEW_MARGIN);
        if (wasInView && !pointsInside(points, visibleArea(getInsets()), IN_VIEW_MARGIN)) {
          const p = homeTarget(nowRef.current);
          fly(p.x, p.y, cam.current.k);
        }
      },
    }),
    [events, fly, geometry, getInsets, homePointsOnScreen, homeTarget, place, viewCentre, zoomAt],
  );

  // Every tick: move the you-are-here dot, split the route into past and ahead,
  // and the first time, point the camera at you and the next stop.
  useLayoutEffect(() => {
    if (now === null) return;
    nowRef.current = now;
    const f = journeyProgress(now, events);
    you.current = pointAt(f);
    if (coneRef.current) coneRef.current.style.transform = `rotate(${headingAt(f)}rad)`;
    const done = f * ROUTE_LENGTH;
    pastRef.current?.setAttribute("stroke-dasharray", `${done} ${DASH_FILL}`);
    aheadRef.current?.setAttribute("stroke-dasharray", `0 ${done} ${DASH_FILL} 0`);

    if (!ready.current) {
      ready.current = true;
      const k = homeZoom();
      const v = viewCentre();
      const target = homeTarget(now);
      cam.current = { k, x: v.cx - target.x * k, y: v.cy - target.y * k };
      mapRef.current?.setAttribute("data-ready", "");
    }
    place();
  }, [now, events, homeTarget, place, viewCentre]);

  // Re-place after the pins' content changes size or the window resizes.
  useEffect(() => {
    const onResize = () => place();
    addEventListener("resize", onResize);
    return () => removeEventListener("resize", onResize);
  }, [place]);

  // Wheel zoom needs a non-passive listener to stop the page from scrolling.
  useEffect(() => {
    const el = mapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(Math.exp(-e.deltaY * 0.0016), e.clientX, e.clientY);
      onUserMove?.("wheel");
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt, onUserMove]);

  useEffect(() => () => cancelAnimationFrame(anim.current), []);

  // ---- pan and pinch ----

  /** The first real movement of a drag or pinch (not a tap). */
  const startMoving = () => {
    const g = gesture.current;
    if (!g || g.moving) return;
    g.moving = true;
    onUserMove?.("start");
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest("[data-pin]")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setAttribute("data-drag", "");
    cancelAnimationFrame(anim.current);
    pinch.current = null;
    if (pointers.current.size === 1) gesture.current = { x: e.clientX, y: e.clientY, moving: false };
    else startMoving(); // a second finger: a pinch
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const ptrs = pointers.current;
    const prev = ptrs.get(e.pointerId);
    if (!prev) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (g && !g.moving && Math.hypot(e.clientX - g.x, e.clientY - g.y) > MAP_DRAG_THRESHOLD_PX) startMoving();
    if (ptrs.size === 1) {
      cam.current.x += e.clientX - prev.x;
      cam.current.y += e.clientY - prev.y;
      place();
    } else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const last = pinch.current;
      if (last) {
        cam.current.x += mx - last.mx;
        cam.current.y += my - last.my;
        zoomAt(d / last.d, mx, my);
      }
      pinch.current = { d, mx, my };
    }
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId)) return;
    pinch.current = null;
    if (pointers.current.size > 0) return;
    e.currentTarget.removeAttribute("data-drag");
    if (gesture.current?.moving) onUserMove?.("end");
    gesture.current = null;
  };

  return (
    <div
      ref={mapRef}
      className={styles.map}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <svg className={styles.svg} aria-label="የ80ኛ ዓመት መርሐግብሮች ካርታ">
        <g ref={camGroupRef}>
          <g dangerouslySetInnerHTML={{ __html: MAP_BACKGROUND_SVG }} />
          <path d={ROUTE_PATH} stroke="#fff" strokeWidth={26} fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={0.95} />
          <path ref={pastRef} d={ROUTE_PATH} stroke="var(--past)" strokeWidth={13} fill="none" strokeLinecap="round" />
          <path ref={aheadRef} d={ROUTE_PATH} stroke="var(--route)" strokeWidth={14} fill="none" strokeLinecap="round" />
        </g>
      </svg>

      <div className={styles.overlay}>
        {geometry.labels.map((label, i) => (
          <div
            key={label.text}
            ref={(el) => {
              labelEls.current[i] = el;
            }}
            className={styles.dist}
          >
            {label.text}
            {label.theme && <small>{label.theme}</small>}
          </div>
        ))}

        {now !== null &&
          statuses !== null &&
          events.map((e, i) => (
            <StopPin
              key={e.slug}
              ref={(el) => {
                pinEls.current[i] = el;
              }}
              event={e}
              status={statuses[i]}
              daysLeft={daysUntil(e.startsAt, now)}
              raised={openSlug === e.slug}
              onSelect={onSelect}
            />
          ))}

        <YouAreHere ref={youRef} coneRef={coneRef} />
      </div>
    </div>
  );
}
